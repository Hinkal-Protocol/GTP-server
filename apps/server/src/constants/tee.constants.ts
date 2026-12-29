export const IS_TEE = process.env.TEE === 'true';
export const TEE_SOCKET = '/run/container_launcher/teeserver.sock';
export const TEE_ATTESTATION_TIMEOUT_MS = 20_000; // 20 s
export const TEE_KEEP_ALIVE_TIMEOUT_MS = 620_000; // 620 s
