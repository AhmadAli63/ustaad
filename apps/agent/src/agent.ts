import { type JobContext, ServerOptions, cli, defineAgent, log } from '@livekit/agents';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: '.env.local' });

export default defineAgent({
  entry: async (ctx: JobContext) => {
    await ctx.connect();
    log().info({ room: ctx.room.name }, 'Ustaad teacher agent joined (skeleton)');
  },
});

cli.runApp(
  new ServerOptions({
    agent: fileURLToPath(import.meta.url),
    agentName: process.env.LIVEKIT_AGENT_NAME ?? 'ustaad-teacher',
  }),
);
