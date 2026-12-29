#!/usr/bin/env python3
"""Upload the 4 Android Release signing secrets to GitHub Actions Secrets API.

Uses GitHub's official libsodium sealed-box encryption (PyNaCl) and Python stdlib urllib.
Never prints secret values, Base64 strings, or API tokens.
"""

from __future__ import annotations

import base64
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

from nacl import encoding, public


API_VERSION = "2022-11-28"


def _github_request(method: str, url: str, token: str, payload: dict | None = None) -> tuple[int, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": API_VERSION,
        "User-Agent": "bsouhoola-android-signing-setup",
    }
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode("utf-8", errors="replace")


def _encrypt_secret(public_key_b64: str, secret_value: str) -> str:
    pub_key = public.PublicKey(public_key_b64.encode("utf-8"), encoding.Base64Encoder())
    sealed_box = public.SealedBox(pub_key)
    encrypted = sealed_box.encrypt(secret_value.encode("utf-8"))
    return base64.b64encode(encrypted).decode("utf-8")


def main() -> int:
    repo = os.environ.get("GITHUB_REPOSITORY", "").strip()
    token = os.environ.get("KEYSTORE_ADMIN_TOKEN", "").strip()
    keystore_path = pathlib.Path(os.environ.get("KEYSTORE_PATH", "android/bsouhoola-release.jks"))
    store_password = os.environ.get("STORE_PASSWORD", "")
    key_alias = os.environ.get("KEY_ALIAS", "").strip()
    key_password = os.environ.get("KEY_PASSWORD", "")

    if not repo or "/" not in repo:
        print("::error::GITHUB_REPOSITORY is missing or invalid.", file=sys.stderr)
        return 1
    if not token:
        print("::error::KEYSTORE_ADMIN_TOKEN is missing.", file=sys.stderr)
        return 1
    if not keystore_path.is_file() or keystore_path.stat().st_size == 0:
        print(f"::error::Keystore file not found or empty at {keystore_path}.", file=sys.stderr)
        return 1
    if not store_password or not key_alias or not key_password:
        print("::error::Store password, key alias, and key password must all be non-empty.", file=sys.stderr)
        return 1

    keystore_b64 = base64.b64encode(keystore_path.read_bytes()).decode("ascii")
    # Ask GitHub Actions runner to mask Base64 in case anything unexpected tries to log it
    print(f"::add-mask::{keystore_b64}")

    allow_overwrite = os.environ.get("ALLOW_OVERWRITE_KEYSTORE", "false").lower() == "true"
    if not allow_overwrite:
        check_url = f"https://api.github.com/repos/{repo}/actions/secrets/ANDROID_KEYSTORE_BASE64"
        check_status, _ = _github_request("GET", check_url, token)
        if check_status == 200:
            print(
                "::error::ANDROID_KEYSTORE_BASE64 already exists in GitHub Secrets; refusing to overwrite it. "
                "Re-run the workflow so it uses the existing saved key.",
                file=sys.stderr,
            )
            return 1
        if check_status not in (404, 200):
            print(
                f"::error::Unable to verify whether ANDROID_KEYSTORE_BASE64 already exists (HTTP {check_status}). "
                "Ensure KEYSTORE_ADMIN_TOKEN has 'Secrets: Read and write' permission.",
                file=sys.stderr,
            )
            return 1

    pub_key_url = f"https://api.github.com/repos/{repo}/actions/secrets/public-key"
    status, body = _github_request("GET", pub_key_url, token)
    if status != 200:
        print(
            f"::error::Failed to fetch repository Actions public key (HTTP {status}). "
            "Ensure KEYSTORE_ADMIN_TOKEN has 'Secrets: Read and write' permission on this repository.",
            file=sys.stderr,
        )
        return 1

    try:
        key_data = json.loads(body)
        key_id = str(key_data["key_id"])
        public_key_b64 = str(key_data["key"])
    except (ValueError, KeyError):
        print("::error::Unexpected response while reading GitHub repository public key.", file=sys.stderr)
        return 1

    secrets_to_save = {
        "ANDROID_KEYSTORE_BASE64": keystore_b64,
        "ANDROID_STORE_PASSWORD": store_password,
        "ANDROID_KEY_ALIAS": key_alias,
        "ANDROID_KEY_PASSWORD": key_password,
    }

    for name, value in secrets_to_save.items():
        encrypted_value = _encrypt_secret(public_key_b64, value)
        put_url = f"https://api.github.com/repos/{repo}/actions/secrets/{name}"
        put_status, _ = _github_request(
            "PUT",
            put_url,
            token,
            {"encrypted_value": encrypted_value, "key_id": key_id},
        )
        if put_status not in (201, 204):
            print(
                f"::error::Failed to save GitHub Secret '{name}' (HTTP {put_status}). "
                "Verify KEYSTORE_ADMIN_TOKEN has 'Secrets: Read and write' permission.",
                file=sys.stderr,
            )
            return 1
        print(f"Saved GitHub Secret: {name} (value redacted)")

    print("All 4 Android Release signing secrets saved successfully to GitHub Actions Secrets.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
