import {
  type JobContext,
  ServerOptions,
  cli,
  defineAgent,
  inference,
  log,
  voice,
} from '@livekit/agents';
import * as anam from '@livekit/agents-plugin-anam';
import * as cartesia from '@livekit/agents-plugin-cartesia';
import * as elevenlabs from '@livekit/agents-plugin-elevenlabs';
import * as fishaudio from '@livekit/agents-plugin-fishaudio';
import * as google from '@livekit/agents-plugin-google';
import * as lemonslice from '@livekit/agents-plugin-lemonslice';
import * as openai from '@livekit/agents-plugin-openai';
import { fileURLToPath } from 'node:url';
import { fetchLessonContext, postEvent } from './api.js';
import { config } from './config.js';
import { parseJobMetadata, type LessonContext } from './metadata.js';
import { buildTeacherPrompt } from './prompt.js';
import { STATUS_TOPIC, buildTools, sendToRoom, type LessonState } from './tools.js';

function makeLLM() {
  if (config.LLM_PROVIDER === 'openai' && config.OPENAI_API_KEY) {
    return new openai.LLM({ model: config.AGENT_LLM_MODEL ?? 'gpt-5.6', apiKey: config.OPENAI_API_KEY });
  }
  if (config.GOOGLE_API_KEY) {
    return new google.LLM({ model: config.AGENT_LLM_MODEL ?? 'gemini-flash-latest', apiKey: config.GOOGLE_API_KEY });
  }
  // no own key: use LiveKit Inference (spends the plan's inference credit)
  log().warn('No GOOGLE_API_KEY/OPENAI_API_KEY: using LiveKit Inference LLM');
  return new inference.LLM({ model: 'google/gemini-flash-latest' });
}

/**
 * Fallback chain (logged): the teacher's cloned voice on its provider (ElevenLabs / Fish Audio / Cartesia)
 * → that provider's default voice → LiveKit Inference stock voice.
 */
export function chooseTTS(lc: LessonContext) {
  const { voiceProvider, voiceId } = lc.avatar;
  const eleven = (id: string, cloned: boolean) => {
    log().info(cloned ? 'TTS: ElevenLabs cloned voice' : 'TTS: ElevenLabs default voice');
    return new elevenlabs.TTS({ apiKey: config.ELEVENLABS_API_KEY, voiceId: id, model: config.ELEVENLABS_TTS_MODEL });
  };
  const fish = (id: string, cloned: boolean) => {
    log().info(cloned ? 'TTS: Fish Audio cloned voice' : 'TTS: Fish Audio default voice');
    return new fishaudio.TTS({ apiKey: config.FISH_API_KEY, model: config.FISH_TTS_MODEL, voiceId: id });
  };
  const cart = (id: string, cloned: boolean) => {
    log().info(cloned ? 'TTS: Cartesia cloned voice' : 'TTS: Cartesia default voice');
    return new cartesia.TTS({ model: 'sonic-3', voice: id, apiKey: config.CARTESIA_API_KEY });
  };
  if (voiceId && voiceProvider === 'elevenlabs' && config.ELEVENLABS_API_KEY) return eleven(voiceId, true);
  if (voiceId && voiceProvider === 'fishaudio' && config.FISH_API_KEY) return fish(voiceId, true);
  if (voiceId && voiceProvider === 'cartesia' && config.CARTESIA_API_KEY) return cart(voiceId, true);
  if (config.ELEVENLABS_API_KEY && config.ELEVENLABS_DEFAULT_VOICE_ID) return eleven(config.ELEVENLABS_DEFAULT_VOICE_ID, false);
  if (config.FISH_API_KEY && config.FISH_DEFAULT_VOICE_ID) return fish(config.FISH_DEFAULT_VOICE_ID, false);
  if (config.CARTESIA_API_KEY && config.CARTESIA_DEFAULT_VOICE_ID) return cart(config.CARTESIA_DEFAULT_VOICE_ID, false);
  log().info('TTS: LiveKit Inference stock voice (no cloned voice available)');
  return new inference.TTS({ model: 'cartesia/sonic-3' });
}

/** Video avatar for this lesson: Anam (avatar id) or LemonSlice (photo URL); null = voice-only. */
export function chooseAvatar(lc: LessonContext) {
  if (lc.mode !== 'avatar') return null;
  const a = lc.avatar;
  if (a.provider === 'anam' && a.anamAvatarId && config.ANAM_API_KEY) {
    return new anam.AvatarSession({
      personaConfig: { name: [lc.teacher.title, lc.teacher.name].filter(Boolean).join(' '), avatarId: a.anamAvatarId, avatarModel: config.ANAM_AVATAR_MODEL },
      apiKey: config.ANAM_API_KEY,
    });
  }
  if (a.provider === 'lemonslice' && a.photoUrl && config.LEMONSLICE_API_KEY) {
    return new lemonslice.AvatarSession({
      agentImageUrl: a.photoUrl,
      agentPrompt: 'A calm, friendly university professor teaching; natural small head movements and hand gestures.',
      agentIdlePrompt: 'Listening attentively, slight nods.',
      idleTimeout: config.IDLE_TIMEOUT_SECONDS,
      apiKey: config.LEMONSLICE_API_KEY,
    });
  }
  return null;
}

export default defineAgent({
  entry: async (ctx: JobContext) => {
    const meta = parseJobMetadata(ctx.job.metadata);
    const lc = await fetchLessonContext(meta.lessonId);
    const maxMinutes = Math.min(lc.maxMinutes, config.LESSON_MAX_MINUTES);
    const avatar = chooseAvatar(lc);
    const useAvatar = !!avatar;
    log().info({ lessonId: lc.lessonId, mode: useAvatar ? `avatar:${lc.avatar.provider}` : 'voice_only', topic: lc.topic }, 'Starting lesson');

    const state: LessonState = { ending: false, quizAsked: [], quizRecorded: false };
    const transcript: { role: 'teacher' | 'student'; text: string; at: string }[] = [];
    let flushed = 0;
    let finished = false;
    let summary: { summary?: string; nextTopics?: string[]; reason: string } = { reason: 'completed' };

    const session = new voice.AgentSession({
      stt: new inference.STT({ model: config.AGENT_STT_MODEL }),
      llm: makeLLM(),
      tts: chooseTTS(lc),
      turnHandling: { turnDetection: new inference.TurnDetector() },
    });

    const flushTranscript = async () => {
      const entries = transcript.slice(flushed);
      if (!entries.length) return;
      flushed = transcript.length;
      await postEvent(lc.lessonId, { type: 'transcript', payload: { entries } });
    };

    const finish = async (reason: string) => {
      if (finished) return;
      finished = true;
      summary.reason = summary.reason === 'completed' ? reason : summary.reason;
      await flushTranscript();
      await postEvent(lc.lessonId, { type: 'ended', payload: summary });
      await sendToRoom(ctx.room, STATUS_TOPIC, { state: 'ended', reason });
    };

    state.endRequested = (s, nextTopics) => {
      summary = { summary: s, nextTopics, reason: 'completed' };
      // let the goodbye play, then close
      setTimeout(() => void finish('completed').then(() => ctx.shutdown('lesson complete')), 8_000);
    };

    // transcript capture (also the live captions source on the client via LiveKit transcriptions)
    let lastActivity = Date.now();
    session.on(voice.AgentSessionEventTypes.ConversationItemAdded, (ev) => {
      const item = ev.item as { role?: string; textContent?: string };
      const text = item.textContent?.trim();
      if (!text || (item.role !== 'user' && item.role !== 'assistant')) return;
      transcript.push({ role: item.role === 'user' ? 'student' : 'teacher', text, at: new Date().toISOString() });
      lastActivity = Date.now();
    });
    session.on(voice.AgentSessionEventTypes.UserStateChanged, () => (lastActivity = Date.now()));
    session.on(voice.AgentSessionEventTypes.AgentStateChanged, (ev) => {
      if ((ev as { newState?: string }).newState === 'speaking') lastActivity = Date.now();
    });

    const teacher = new voice.Agent({ instructions: buildTeacherPrompt({ ...lc, maxMinutes }), tools: buildTools(ctx.room, lc, state) });

    await ctx.connect();

    if (avatar) {
      try {
        await avatar.start(session, ctx.room); // the avatar worker joins and publishes synced audio + video
      } catch (err) {
        log().error({ err, provider: lc.avatar.provider }, 'Avatar failed to start; continuing voice-only');
        await sendToRoom(ctx.room, STATUS_TOPIC, { mode: 'voice_only', reason: 'avatar_failed' });
      }
    }

    await session.start({
      agent: teacher,
      room: ctx.room,
      // with an avatar, audio goes to the avatar worker which publishes synced audio+video
      ...(useAvatar ? { outputOptions: { audioEnabled: false } } : {}),
    });
    await postEvent(lc.lessonId, { type: 'started', payload: {} });
    session.generateReply({
      instructions: `Greet ${lc.student.name} by name, say the topic "${lc.topic}" and a 3-part plan in under 20 seconds, then begin part 1 by calling writeOnBoard.`,
    });

    // ---- timers & cost guards
    const startedAt = Date.now();
    const flushTimer = setInterval(() => void flushTranscript(), 10_000);
    const wrapUpTimer = setTimeout(
      () => {
        if (state.ending) return;
        session.generateReply({
          instructions: state.quizRecorded
            ? 'Time is almost up. Summarise in 3 sentences, suggest 2 next topics and call endLesson.'
            : 'About one minute left. Ask one quick oral question (use giveQuiz with 2 questions if you have not), then summarise and call endLesson.',
        });
      },
      Math.max(30_000, (maxMinutes - 1) * 60_000),
    );
    const hardStop = setTimeout(async () => {
      if (finished) return;
      summary.reason = 'time_limit';
      session.say("We're out of time for today. Great work! Your summary is saved in My lessons.", { allowInterruptions: false });
      setTimeout(() => void finish('time_limit').then(() => ctx.shutdown('time limit')), 6_000);
    }, maxMinutes * 60_000);
    const idleTimer = setInterval(() => {
      if (Date.now() - lastActivity > config.IDLE_TIMEOUT_SECONDS * 1000 && Date.now() - startedAt > 30_000 && !finished) {
        summary.reason = 'idle';
        void finish('idle').then(() => ctx.shutdown('idle'));
      }
    }, 5_000);

    ctx.addShutdownCallback(async () => {
      clearInterval(flushTimer);
      clearInterval(idleTimer);
      clearTimeout(wrapUpTimer);
      clearTimeout(hardStop);
      await finish(summary.reason === 'completed' ? 'disconnected' : summary.reason);
    });

    // student left → end
    ctx.room.on('participantDisconnected', (p) => {
      if (p.identity.startsWith('student_')) void finish('student_left').then(() => ctx.shutdown('student left'));
    });
  },
});

cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url), agentName: config.LIVEKIT_AGENT_NAME }));
