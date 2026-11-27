import { EventEmitter } from 'events';
import mqtt, { type MqttClient } from 'mqtt';
import { PING_MS, TOPICS, type ArmCommand, type ArmLimits, type ArmState } from '../../../shared/protocol';

function parse(payload: Buffer): unknown {
  try {
    return JSON.parse(payload.toString());
  } catch {
    return undefined;
  }
}

/** Server-side link to the arm (real or simulated) over MQTT. Events: 'state', 'connection', 'limits'. */
export class ArmGateway extends EventEmitter {
  private _online = false;
  private _lastState: ArmState | null = null;
  private pingTimer: NodeJS.Timeout | null = null;

  private constructor(private readonly client: MqttClient) {
    super();
    client.on('error', () => {});
    client.on('close', () => this.setOnline(false));
    client.on('message', (topic, payload) => this.onMessage(topic, payload));
  }

  static async connect(mqttUrl: string): Promise<ArmGateway> {
    const client = mqtt.connect(mqttUrl);
    const gw = new ArmGateway(client);
    await new Promise<void>((resolve, reject) => {
      client.once('error', reject);
      client.once('connect', () => {
        client.removeListener('error', reject);
        resolve();
      });
    });
    await new Promise<void>((resolve, reject) => {
      client.subscribe([TOPICS.state, TOPICS.status, TOPICS.limits], (err) => (err ? reject(err) : resolve()));
    });
    gw.pingTimer = setInterval(() => client.publish(TOPICS.ping, '{}'), PING_MS);
    return gw;
  }

  get online(): boolean {
    return this._online;
  }

  get lastState(): ArmState | null {
    return this._lastState;
  }

  send(cmd: ArmCommand): void {
    this.client.publish(TOPICS.cmd, JSON.stringify(cmd));
  }

  async close(): Promise<void> {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
    await this.client.endAsync();
  }

  private setOnline(online: boolean): void {
    if (online === this._online) return;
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
      this.emit('limits', data as ArmLimits);
    }
  }
}
