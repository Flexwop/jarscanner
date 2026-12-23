// Names of the game in published mods.
// Mojang names: in the game since 26.1, in the client mappings since 1.14.4
// (https://piston-meta.mojang.com/mc/game/version_manifest_v2.json), NeoForge, Forge from 1.20.6
// SRG names (func_123_a, m_123_): Forge up to 1.20.4, class names of their time
// Intermediary: Fabric up to 1.21.11
//
// The numbers are from the joined.srg and joined.tsrg files of MCP and MCPConfig,
// https://maven.minecraftforge.net/de/oceanlabs/mcp/, Copyright (c) 2018 Forge Development LLC, used
// under its zlib-like licence, and from https://maven.fabricmc.net/net/fabricmc/intermediary/ (CC0).
const user = [
  'net/minecraft/client/User',
  // Forge up to 1.16.5
  'net/minecraft/util/Session',
  'net/minecraft/class_320',
  // Yarn: https://maven.fabricmc.net/docs/yarn-1.21.11+build.3/net/minecraft/client/session/Session.html
  'net/minecraft/client/session/Session',
  'net/minecraft/client/util/Session',
];

// the token, and the "token:...:..." text
const tokenNames = ['getAccessToken', 'getSessionId'];
// unique in the game, so they count as plain text too
const tokenNumbers = [
  // Forge 1.7.10 to 1.16.5
  ...['func_148254_d', 'func_111286_b', 'field_148258_c'],
  // Forge 1.17 to 1.20.4
  ...['m_92547_', 'm_92544_', 'f_92537_'],
  // Fabric
  ...['method_1674', 'method_1675', 'field_1983'],
];

export const sessionTokens = user.flatMap((owner) =>
  [...tokenNames, ...tokenNumbers].map((name) => `${owner}.${name}`),
);

const senders: Record<string, readonly string[]> = {
  // up to 1.12.2, up to 1.16.5, from 1.17 on; numbers in the same order
  'net/minecraft/client/entity/EntityClientPlayerMP': ['func_71165_d'],
  'net/minecraft/client/entity/EntityPlayerSP': ['func_71165_d'],
  'net/minecraft/client/entity/player/ClientPlayerEntity': ['func_71165_d'],
  'net/minecraft/client/player/LocalPlayer': [
    ...['chat', 'chatSigned', 'commandSigned', 'commandUnsigned'],
    ...['m_108739_', 'm_240287_', 'm_234148_', 'm_242614_'],
  ],
  'net/minecraft/class_746': ['method_3142', 'method_44096', 'method_44098', 'method_44099'],
  // since 1.19.3
  'net/minecraft/client/multiplayer/ClientPacketListener': [
    ...['sendChat', 'sendCommand', 'sendUnsignedCommand', 'sendUnattendedCommand'],
    ...['m_246175_', 'm_246623_', 'm_246979_'],
  ],
  'net/minecraft/class_634': ['method_45729', 'method_45730', 'method_45731', 'method_71927'],
  // https://jd.papermc.io/paper/
  'org/bukkit/Bukkit': ['dispatchCommand'],
  'org/bukkit/Server': ['dispatchCommand'],
  'org/bukkit/entity/Player': ['chat', 'performCommand'],
};

export const commandSenders = Object.entries(senders).flatMap(([owner, names]) =>
  names.map((name) => `${owner}.${name}`),
);

export const tokenNumber = new RegExp(`^(?:${tokenNumbers.join('|')})$`);
