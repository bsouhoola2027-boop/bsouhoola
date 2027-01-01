/**
 * B.souHooLA – Unified Service Layer Barrel
 * Clean separation between UI components, business logic, and Firebase backend calls.
 */
export * from '../core/config/firebase';
export * from '../domain/models';
export { classifyServiceRequest, type ServiceClassificationMatch } from '../domain/serviceClassifier';

export * as googleAuthService from '../lib/googleAuth';
export * as fcmService from '../lib/fcm';
export * as dbService from '../lib/db';
export * as geoService from '../lib/geo';
export * as phoneService from '../lib/phone';

export * from './offers.service';
export * from './platform.service';
export * from './migration.service';
