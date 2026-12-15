import { Logger } from './logger';

export const requireEnv = (environmentVariableName: string): string => {
  const envVar = process.env[environmentVariableName];
  if (!envVar) {
    Logger.error(`Error: ${environmentVariableName} environment variable not set`);
    process.exitCode = 1;
    process.exit();
  }
  return envVar;
};
