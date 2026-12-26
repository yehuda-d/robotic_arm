import mqtt from 'mqtt';
import { TOPICS, type ArmCommand, type ArmLimits } from '../../../shared/protocol';
import { ArmCore } from './armCore';

const CONNECT_TIMEOUT_MS = 5000;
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
export interface SimArm {
  close(): Promise<void>;
  /** Test-only: die without DISCONNECT so the broker fires the LWT. */
  kill(): Promise<void>;
  /** Test-only: drop the socket; the client reconnects on its own. */
  drop(): void;
  /** Fault injection: false cuts the link without a goodbye, true brings it back. */
  setLink(up: boolean): void;
  /** Fault injection: stay connected but ignore commands and publish nothing. */
  setMuted(muted: boolean): void;
}

export async function startSimArm(mqttUrl: string, limits: ArmLimits): Promise<SimArm> {
  const core = new ArmCore(limits, Date.now());
  const client = mqtt.connect(mqttUrl, {
    queueQoSZero: false,
    will: { topic: TOPICS.status, payload: Buffer.from('offline'), retain: true, qos: 0 },
  });

  let lastJson = '';
  let lastPublish = 0;
  let muted = false;

  const publishState = (): void => {
    const json = JSON.stringify(core.tick(Date.now()));
    if (muted || !client.connected) return;
    const now = Date.now();
    const elapsed = now - lastPublish;
    if ((json !== lastJson && elapsed >= MIN_MOVING_INTERVAL_MS) || elapsed >= IDLE_INTERVAL_MS) {
      lastJson = json;
      lastPublish = now;
      client.publish(TOPICS.state, json, { retain: true });
    }
  };

  client.on('message', (topic, payload) => {
    if (muted) return;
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

  client.on('error', (err) => console.warn('[mqtt] sim', err.message));
  let connects = 0;
  const announce = (): void => {
    client.publish(TOPICS.limits, JSON.stringify(limits), { retain: true });
    client.publish(TOPICS.status, 'online', { retain: true });
    publishState();
  };
  client.on('connect', () => {
    connects += 1;
    if (connects === 1) return;
    // After a reconnect the arm never moves by itself (spec section 4).
    core.handle({ type: 'stop' }, Date.now());
    client.subscribe([TOPICS.cmd, TOPICS.ping]);
    announce();
  });
  let timeout: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        client.once('connect', () => {
          client.subscribe([TOPICS.cmd, TOPICS.ping], (err) => (err ? reject(err) : resolve()));
        });
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('MQTT connect timeout')), CONNECT_TIMEOUT_MS);
      }),
    ]);
  } catch (err) {
    client.end(true);
    throw err;
  } finally {
    clearTimeout(timeout);
  }
  announce();
  const timer = setInterval(publishState, TICK_MS);

  return {
    close: async () => {
      clearInterval(timer);
      await new Promise<void>((resolve) => client.publish(TOPICS.status, 'offline', { retain: true }, () => resolve()));
      await client.endAsync();
    },
    kill: async () => {
      clearInterval(timer);
      await client.endAsync(true);
    },
    drop: () => {
      (client as unknown as { stream: { destroy(): void } }).stream.destroy();
    },
    setLink: (up) => {
      if (up && !client.connected) client.reconnect();
      if (!up) client.end(true);
    },
    setMuted: (m) => {
      muted = m;
    },
  };
}
