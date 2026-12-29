import { spawn } from 'node:child_process';
import { Logger } from '../src/functions/utils/logger';
import { getTeeCredentials } from '../src/services/tee/credentials';
import SECRET_NAMES from './tee-secrets.json';

const SECRET_MANAGER_API = 'https://secretmanager.googleapis.com/v1';

interface AccessResponse {
  payload: { data: string };
}

const fetchSecrets = async (): Promise<Record<string, string>> => {
  const audience = process.env.WIF_AUDIENCE;
  if (!audience) throw new Error('WIF_AUDIENCE not set');

  const credentials = getTeeCredentials(audience);
  const entries = await Promise.all(
    SECRET_NAMES.map(async (name) => {
      const secret = `projects/${process.env.GCP_PROJECT_ID}/secrets/${process.env.DEPLOYMENT_MODE}-${name}/versions/latest`;
      const { data } = await credentials.request<AccessResponse>({ url: `${SECRET_MANAGER_API}/${secret}:access` });
      return [name, Buffer.from(data.payload.data, 'base64').toString('utf8')];
    }),
  );
  return Object.fromEntries(entries);
};

const main = async (): Promise<void> => {
  Object.assign(process.env, await fetchSecrets());
  const [command, ...args] = process.argv.slice(2);
  spawn(command, args, { stdio: 'inherit' }).on('exit', (code) => process.exit(code ?? 1));
};

main().catch((error) => {
  Logger.error(error);
  process.exit(1);
});
