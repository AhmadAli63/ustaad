import { AccessToken, AgentDispatchClient, RoomAgentDispatch, RoomConfiguration, RoomServiceClient } from 'livekit-server-sdk';
import { configured, env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { notConfigured } from '../lib/errors.js';

export type DispatchMetadata = {
  lessonId: string;
  topic: string;
  studentName: string;
  semester?: number | null;
  mode: 'avatar' | 'voice_only';
};

const httpUrl = () => env.LIVEKIT_URL!.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');

export function assertLiveKit() {
  if (!configured().livekit) throw notConfigured('livekit');
}

/** Participant token that also dispatches the AI Teacher agent when the room is first created. */
export async function lessonToken(opts: { userId: string; name: string; roomName: string; metadata: DispatchMetadata; dispatch: boolean }) {
  assertLiveKit();
  const at = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity: `student_${opts.userId}`,
    name: opts.name,
    ttl: '30m',
  });
  at.addGrant({ roomJoin: true, room: opts.roomName, canPublish: true, canSubscribe: true, canPublishData: true });
  if (opts.dispatch) {
    at.roomConfig = new RoomConfiguration({
      agents: [new RoomAgentDispatch({ agentName: env.LIVEKIT_AGENT_NAME, metadata: JSON.stringify(opts.metadata) })],
    });
  }
  return at.toJwt();
}

/** For reconnects: token dispatch only fires on room creation, so dispatch explicitly if no agent is present. */
export async function ensureAgentDispatched(roomName: string, metadata: DispatchMetadata) {
  assertLiveKit();
  const rooms = new RoomServiceClient(httpUrl(), env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
  const existing = await rooms.listRooms([roomName]).catch(() => []);
  if (!existing.length) return 'room-will-be-created';
  const participants = await rooms.listParticipants(roomName).catch(() => []);
  // agent participants have kind AGENT (4)
  if (participants.some((p) => Number(p.kind) === 4)) return 'agent-present';
  const dispatcher = new AgentDispatchClient(httpUrl(), env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
  await dispatcher.createDispatch(roomName, env.LIVEKIT_AGENT_NAME, { metadata: JSON.stringify(metadata) });
  return 'dispatched';
}

export async function deleteRoom(roomName: string) {
  if (!configured().livekit) return;
  try {
    await new RoomServiceClient(httpUrl(), env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET).deleteRoom(roomName);
  } catch (err) {
    logger.debug({ err, roomName }, 'deleteRoom failed (probably already closed)');
  }
}
