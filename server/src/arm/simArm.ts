import mqtt from 'mqtt';
import { TOPICS, type ArmCommand, type ArmLimits } from '../../../shared/protocol';
import { ArmCore } from './armCore';

const TICK_MS = 50;
const MIN_MOVING_INTERVAL_MS = 100;
const IDLE_INTERVAL_MS = 1000;

function parse(payload: Buffer): unknown {
  try {
    return JSON.parse(payload.toString());
  } catch {
    return undefined;
  }
}

/** Simulated arm: ArmCore driven over MQTT exactly like the firmware. */
export async function startSimArm(mqttUrl: string, limits: ArmLimits): Promise<{ close(): Promise<void> }> {
  const core = new ArmCore(limits, Date.now());
  const client = mqtt.connect(mqttUrl, {
    will: { topic: TOPICS.status, payload: Buffer.from('offline'), retain: true, qos: 0 },
  });

  let lastJson = '';
  let lastPublish = 0;

  const publishState = (): void => {
    const json = JSON.stringify(core.tick(Date.now()));
    const now = Date.now();
    const elapsed = now - lastPublish;
    if ((json !== lastJson && elapsed >= MIN_MOVING_INTERVAL_MS) || elapsed >= IDLE_INTERVAL_MS) {
      lastJson = json;
      lastPublish = now;
      client.publish(TOPICS.state, json, { retain: true });
    }
  };

  client.on('message', (topic, payload) => {
    if (topic === TOPICS.ping) {
      core.handle({ type: 'ping' }, Date.now());
      return;
    }
    if (topic !== TOPICS.cmd) return;
    const cmd = parse(payload);
    if (cmd && typeof cmd === 'object' && typeof (cmd as { type?: unknown }).type === 'string') {
      core.handle(cmd as ArmCommand, Date.now());
    }
  });

  await new Promise<void>((resolve, reject) => {
    client.once('error', reject);
    client.once('connect', () => {
      client.removeListener('error', reject);
      resolve();
    });
  });
  client.on('error', () => {});
  await new Promise<void>((resolve, reject) => {
    client.subscribe([TOPICS.cmd, TOPICS.ping], (err) => (err ? reject(err) : resolve()));
  });
  client.publish(TOPICS.limits, JSON.stringify(limits), { retain: true });
  client.publish(TOPICS.status, 'online', { retain: true });
  publishState();
  const timer = setInterval(publishState, TICK_MS);

  return {
    close: async () => {
      clearInterval(timer);
      await new Promise<void>((resolve) => client.publish(TOPICS.status, 'offline', { retain: true }, () => resolve()));
      await client.endAsync();
    },
  };
}
