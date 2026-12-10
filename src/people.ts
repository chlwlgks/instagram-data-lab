import { dmStats } from "./dmStats.ts";
import { accountStats } from "./interactions.ts";
import type { Social } from "./model.ts";

export function peopleIndex(s: Social) {
  const accounts = new Map(accountStats(s).rows.map(r => [r.account,r]));
  const rooms = dmStats(s).rows.filter(r => r.kind === "direct");
  const links = new Map<number,{account:string; source:string}>();
  const normalized = (v:string) => v.trim().normalize().replace(/^@/,"").toLowerCase();
  const candidates = rooms.map(r => {
    const ids = s.conversations[r.index].memberAccounts || [];
    const names = new Set(ids.filter(i => normalized(i.name) === normalized(r.name)).map(i => normalized(i.username)));
    const username = [...names][0];
    if (names.size === 1 && /^[\w.]{1,30}$/.test(username)) return {account:username, explicit:true};
    const name = normalized(r.name);
    return {account: !names.size && accounts.has(name) ? name : "", explicit:false};
  });
  rooms.forEach((r,i) => {
    const c = candidates[i];
    if (c.account && (c.explicit || candidates.filter(v => v.account === c.account).length === 1))
      links.set(r.index,{account:c.account,source:c.explicit ? "참여자 사용자 이름" : "표시 이름 일치 · 추정"});
  });
  return {accounts,rooms,links};
}
