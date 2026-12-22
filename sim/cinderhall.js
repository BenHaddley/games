// How hard is Cinderhall? A bot plays it, with no headset and no renderer.
//   node sim/cinderhall.js              the default bot over 30 seeds
//   node sim/cinderhall.js --acc 0.4    a worse shot (0..1)
//   node sim/cinderhall.js --seeds 100
const C = require('../cinderhall-play.js');
const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i > 0 ? Number(process.argv[i + 1]) : def; };
const skill = { acc: arg('acc', .6), react: arg('react', .25) };
const seeds = arg('seeds', 30), SPEED = 3, DT = 1 / 30;

function play(seed, maxSeconds = 900) {
    const game = C.newGame(seed), brain = {};
    const log = { levels: [], deaths: 0, hurt: 0 };
    C.begin(game);
    for (let t = 0; t < maxSeconds; t += DT) {
        if (game.phase === 'dead') { if (++log.deaths > 6) break; C.retry(game); C.begin(game); continue; }
        if (game.phase === 'cleared') { log.levels.push({ level: game.level, time: +game.time.toFixed(0), hp: game.player.hp }); if (game.level >= C.LEVELS.length) return { ...log, won: true, t, score: game.score }; C.nextLevel(game); C.begin(game); continue; }
        const p = game.player, plan = C.pilot(game, brain, DT, skill);
        C.walk(game, plan.mx * SPEED * DT, plan.mz * SPEED * DT);
        if (plan.aim) {
            for (const hand of ['left', 'right']) C.fire(game, hand, p.x, p.y - .3, p.z, plan.aim.x - p.x, plan.aim.y - (p.y - .3), plan.aim.z - p.z);
        }
        C.step(game, DT);
        for (const ev of game.events) if (ev.type === 'hurt') log.hurt += ev.dmg;
        game.events.length = 0;
    }
    return { ...log, won: false, t: maxSeconds, score: game.score, level: game.level };
}
if (require.main === module) {
    let won = 0, deaths = 0;
    const times = [];
    for (let s = 1; s <= seeds; s++) {
        const r = play(s);
        if (r.won) { won++; times.push(r.t); }
        deaths += r.deaths;
        if (seeds <= 12) console.log(s, r.won ? 'WON ' : 'LOST', 'deaths', r.deaths, 'levels', JSON.stringify(r.levels), r.level ? 'stuck on ' + r.level : '');
    }
    console.log(`won ${won}/${seeds}  deaths/run ${(deaths / seeds).toFixed(1)}  median finish ${times.sort((a, b) => a - b)[times.length >> 1]?.toFixed(0) || '-'}s  skill ${JSON.stringify(skill)}`);
}
module.exports = { play };
