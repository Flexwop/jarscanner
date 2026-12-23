import type { DescriptorFormat } from '../../scan/metadata/descriptor';

export const formatNames: Record<DescriptorFormat, string> = {
  fabric: 'Fabric mod',
  quilt: 'Quilt mod',
  // own file since 20.5: https://neoforged.net/news/20.5release/
  forge: 'Forge mod',
  neoforge: 'NeoForge mod',
  'legacy-forge': 'Forge mod for Minecraft 1.12 or older',
  // BungeeCord falls back to plugin.yml
  bukkit: 'Bukkit, Spigot, Paper or BungeeCord plugin',
  paper: 'Paper plugin',
  bungee: 'BungeeCord or Waterfall plugin',
  velocity: 'Velocity plugin',
  mrpack: 'Modrinth modpack',
};
