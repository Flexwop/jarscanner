import type { CallGraph } from '../graph/callGraph';
import type { GraphClass } from '../graph/graphClasses';
import type { Finding } from '../findings';
import type { FactId, Match } from './match';

// these keep their names in published jars
const gameApi =
  /^(?:net\/minecraft|com\/mojang|org\/bukkit|org\/spigotmc|io\/papermc|com\/destroystokyo|net\/md_5|com\/velocitypowered|net\/kyori|net\/minecraftforge|cpw\/mods|net\/neoforged|net\/fabricmc|org\/quiltmc|org\/spongepowered)\//;
// needed to start and to log
const startApi =
  /^(?:net\/fabricmc\/(?:api|loader)|org\/quiltmc\/loader|net\/minecraftforge\/(?:fml|api\/distmarker)|cpw\/mods\/fml|net\/neoforged\/(?:fml|bus|api)|org\/bukkit\/plugin|net\/md_5\/bungee\/api\/plugin|com\/velocitypowered\/api\/(?:plugin|event))\//;

const touchesGame = (name: string) => gameApi.test(name) && !startApi.test(name);

const loads: readonly FactId[] = ['url-loader', 'defines', 'EXEC-001'];

/** META-009: connects and loads or starts something, but never uses the game. */
export function matchLoaderOnly(
  matches: readonly Match[],
  chains: readonly Finding[],
  graph: CallGraph,
  classes: readonly GraphClass[],
): Match[] {
  if (graph.incomplete) return [];
  const inReached = (ids: readonly FactId[]) =>
    matches.find(({ id, evidence: { path, method } }) => {
      const number = ids.includes(id) ? graph.method(path, method) : null;
      return number !== null && graph.isReached(number);
    });
  const parts = [inReached(['connects']), inReached(loads)];
  if (!parts.every((part) => part !== undefined)) return [];
  if (classes.some(({ parents }) => parents.some(touchesGame))) return [];
  const used = graph.knowsReach ? graph.reachedOwners() : graph.owners();
  for (const owner of used) if (touchesGame(owner)) return [];
  const downloadsCode = chains.some(
    ({ id, link, unreached }) => id === 'CHAIN-002' && link === 'calls' && !unreached,
  );
  const severity = downloadsCode ? 'high' : 'medium';
  return parts.map(({ evidence }) => ({ id: 'META-009', severity, evidence }));
}
