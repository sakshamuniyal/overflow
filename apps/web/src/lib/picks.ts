/** A backer's routes with everything My picks shows: each raise, the route's vault, and claims. */
import type { Address } from "@solana/kit";
import { findEscrow, findTokenAccount, LegStatus, type Leg, presale, presaleTimes, type Route } from "@overflow/client";
import { fetchRaises, fetchRoutesOf, rpc, tokenBalance, type RaiseView } from "./chain";

export interface LegView {
  index: number;
  leg: Leg;
  /** The test raise's numbered view, if it is one of ours. */
  raise: RaiseView | undefined;
  presale: presale.Presale;
  /** Tokens already claimed from this raise; undefined if the route never had an escrow there. */
  claimed: bigint | undefined;
}

export interface RouteView {
  address: Address;
  route: Route;
  legs: LegView[];
  /** Money in the route itself: between raises, or waiting to come home. */
  vault: bigint;
}

export async function fetchPicks(owner: Address): Promise<RouteView[]> {
  const [routes, raises] = await Promise.all([fetchRoutesOf(owner), fetchRaises().catch(() => [] as RaiseView[])]);
  if (routes.length === 0) return [];
  const byAddress = new Map(raises.map((r) => [r.address, r]));

  const legAddresses = routes.flatMap(({ route }) => route.legs.slice(0, route.legCount).map((l) => l.presale));
  const unique = [...new Set(legAddresses)];
  const presales = new Map(
    (await presale.fetchAllPresale(rpc, unique, { commitment: "confirmed" })).map((a) => [a.address, a.data])
  );

  return Promise.all(
    routes.map(async ({ address, route }) => {
      const legs = route.legs.slice(0, route.legCount);
      const escrows = await presale.fetchAllMaybeEscrow(
        rpc,
        await Promise.all(legs.map((l) => findEscrow(l.presale, address))),
        { commitment: "confirmed" }
      );
      const vault = await tokenBalance(await findTokenAccount(route.quoteMint, address));
      return {
        address,
        route,
        vault,
        legs: legs.map((leg, index) => {
          const escrow = escrows[index];
          return {
            index,
            leg,
            raise: byAddress.get(leg.presale),
            presale: presales.get(leg.presale)!,
            claimed: escrow.exists ? escrow.data.totalClaimedToken : undefined,
          };
        }),
      };
    })
  );
}

export const timesOf = (view: RouteView) => view.legs.map((l) => presaleTimes(l.presale));

/** What this raise kept of the backer's money, once it has closed and the refund has been collected. */
export const keptBy = (l: LegView) => (l.leg.status === LegStatus.Settled ? l.leg.deposited - l.leg.refunded : 0n);
