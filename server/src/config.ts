import type { ArmLimits } from '../../shared/protocol';

export const DEFAULT_LIMITS: ArmLimits = {
  base: { min: 25, max: 135, home: 80 },
  right: { min: 55, max: 125, home: 90 },
  left: { min: 75, max: 105, home: 90 },
  gripper: { min: 55, max: 125, home: 120, open: 120, closed: 60 },
};

export const config = {
  httpPort: 3000,
  mqttPort: 1883,
  armMode: process.env.ARM_MODE ?? 'sim',
  camMode: process.env.CAM_MODE ?? 'sim',
  dbPath: 'data/sortarm.db',
  uploadsDir: 'uploads',
};
