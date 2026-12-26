import { EventEmitter } from 'events';
import mqtt, { type MqttClient } from 'mqtt';
import { PING_MS, TOPICS, type ArmCommand, type ArmLimits, type ArmState } from '../../../shared/protocol';

const CONNECT_TIMEOUT_MS = 5000;

function parse(payload: Buffer): unknown {
  try {
    return JSON.parse(payload.toString());
  } catch {
    return undefined;
  }
}

/** Server-side link to the arm (real or simulated) over MQTT. Events: 'state', 'connection', 'limits'. */
export class ArmGateway extends EventEmitter {
  private closed = false;
  private _online = false;
  private _lastState: ArmState | null = null;
  private _lastLimits: ArmLimits | null = null;
  private pingTimer: NodeJS.Timeout | null = null;

  private constructor(private readonly client: MqttClient) {
    super();
    client.on('error', (err) => console.warn('[mqtt] gateway', err.message));
    client.on('close', () => this.setOnline(false));
    client.on('message', (topic, payload) => this.onMessage(topic, payload));
  }

  static async connect(mqttUrl: string): Promise<ArmGateway> {
    const client = mqtt.connect(mqttUrl, { queueQoSZero: false });
    const gw = new ArmGateway(client);
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        new Promise<void>((resolve, reject) => {
          client.once('connect', () => {
            client.subscribe([TOPICS.state, TOPICS.status, TOPICS.limits], (err) => (err ? reject(err) : resolve()));
          });
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('MQTT connect timeout')), CONNECT_TIMEOUT_MS);
        }),
      ]);
    } catch (err) {
      gw.closed = true;
      client.end(true);
      throw err;
    } finally {
      clearTimeout(timer);
    }
    gw.pingTimer = setInterval(() => {
      if (client.connected) client.publish(TOPICS.ping, '{}');
    }, PING_MS);
    return gw;
  }

  get online(): boolean {
    return this._online;
  }

  get lastState(): ArmState | null {
    return this._lastState;
  }

  get lastLimits(): ArmLimits | null {
    return this._lastLimits;
  }

  /** Returns false when the command could not leave the server. True says nothing about execution. */
  send(cmd: ArmCommand): boolean {
    if (!this.client.connected) return false;
    this.client.publish(TOPICS.cmd, JSON.stringify(cmd));
    return true;
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
    await this.client.endAsync();
  }

  private setOnline(online: boolean): void {
    if (this.closed || online === this._online) return;
    this._online = online;
    this.emit('connection', { online });
  }

  private onMessage(topic: string, payload: Buffer): void {
    if (topic === TOPICS.status) {
      const s = payload.toString();
      if (s === 'online') this.setOnline(true);
      else if (s === 'offline') this.setOnline(false);
      return;
    }
    const data = parse(payload);
    if (!data || typeof data !== 'object') return;
    if (topic === TOPICS.state) {
      this._lastState = data as ArmState;
      this.emit('state', this._lastState);
    } else if (topic === TOPICS.limits) {
      this._lastLimits = data as ArmLimits;
      this.emit('limits', this._lastLimits);
    }
  }
}
