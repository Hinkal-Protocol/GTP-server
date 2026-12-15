import { isIPv6 } from 'node:net';
import { IPV6_GROUPS, IPV6_NETWORK_GROUPS, IPV6_SPECIAL_GROUPS } from '@/constants';

const IPV4_MAPPED = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;

const groupsOf = (address: string): string[] => {
  const [head, tail] = address.split('::');
  const left = head ? head.split(':') : [];
  if (tail === undefined) return left;
  const right = tail ? tail.split(':') : [];
  const embeddedIpv4 = right.at(-1)?.includes('.') ? 1 : 0;
  const zeros = Array<string>(IPV6_GROUPS - left.length - right.length - embeddedIpv4).fill('0');
  return [...left, ...zeros, ...right];
};

// One IPv6 customer gets a whole /64, so per-address limits key on that network instead
export const networkOf = (address: string): string => {
  const [bare] = address.split('%');
  const mapped = IPV4_MAPPED.exec(bare);
  if (mapped) return mapped[1];
  if (!isIPv6(bare)) return bare;
  const groups = groupsOf(bare.toLowerCase()).map((group) =>
    group.includes('.') ? group : parseInt(group, 16).toString(16),
  );
  // Loopback, unspecified and hex-written IPv4-mapped addresses all sit in ::/80; collapsing them would merge everyone
  if (groups.slice(0, IPV6_SPECIAL_GROUPS).every((group) => group === '0')) return bare;
  return `${groups.slice(0, IPV6_NETWORK_GROUPS).join(':')}::/64`;
};
