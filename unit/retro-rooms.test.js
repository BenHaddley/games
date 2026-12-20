// The seats in a TV room (retro-rooms.js): who keeps one, and who is still listened to.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'retro-rooms.js'), 'utf8');

function room(extra = {}) {
    let now = 1000, onConnection;   // 0 would read as "never heard"
    const clock = { performance: { now: () => now }, Date: { now: () => now } };
    const stubs = {
        clientId: () => 'host1', savedName: () => '', saveName() {}, saveRole() {}, makeRoomCode: () => 'ABCD',
        Peer: function () {}, window: {},
        hostPeer: (id, o) => { onConnection = o.onConnection; o.onOpen(id); return { destroy() {} }; }
    };
    const RetroRooms = new Function(...Object.keys(stubs), 'performance', 'Date', source + '; return RetroRooms;')(
        ...Object.values(stubs), clock.performance, clock.Date);
    const inputs = [];
    let playing = false;
    const host = RetroRooms.connect('t-', {
        accepting: () => !playing, notice() {}, onRoster() {}, onView() {},
        onInput: (id, msg) => inputs.push([id, msg.type]), ...extra
    });
    host.host();
    function phone(id, name, type = 'join') {
        const handlers = {};
        const conn = { open: true, got: [], on: (event, fn) => { handlers[event] = fn; }, send: msg => conn.got.push(msg) };
        onConnection(conn);
        conn.say = msg => handlers.data(msg);
        conn.drop = () => { conn.open = false; handlers.close?.(); };
        conn.say({ type, id, name });
        return conn;
    }
    return { host, phone, inputs, wait: ms => { now += ms; }, play: on => { playing = on; } };
}
const online = host => host.roster().filter(s => s.online).map(s => s.name);

test('a phone that dozed off for a while is still in the room when the round ends', () => {
    const r = room({ holdMs: 180000 });
    const ann = r.phone('ann1', 'Ann'), bo = r.phone('bob1', 'Bo');
    r.wait(40000);
    ann.say({ type: 'hb' });
    r.host.prune();
    assert.deepEqual(r.host.roster().map(s => s.name), ['Ann', 'Bo']);
    bo.say({ type: 'hb' });
    assert.deepEqual(online(r.host), ['Ann', 'Bo']);
});

test('a phone that wakes after its seat was given up gets it back', () => {
    const r = room();
    const ann = r.phone('ann1', 'Ann'), bo = r.phone('bob1', 'Bo');
    r.wait(40000);
    ann.say({ type: 'hb' });
    r.host.prune();
    assert.deepEqual(r.host.roster().map(s => s.name), ['Ann']);
    bo.say({ type: 'hb' });
    assert.deepEqual(online(r.host), ['Ann', 'Bo']);
    bo.got.length = 0;
    r.host.publish({ phase: 'results' });
    assert.equal(bo.got.length, 1, 'and it hears the room again');
});

test('a player who rejoins by name is listened to, not just shown the game', () => {
    const r = room();
    r.phone('ann1', 'Ann').drop();
    r.play(true);
    r.host.prune();
    r.play(false);
    const first = r.phone('bob1', 'Bo');
    r.wait(5000);                                 // rejoining while the old seat still looks live
    const again = r.phone('bob2', 'Bo');          // same name, new tab
    r.wait(10000);
    again.say({ type: 'hb' });
    r.wait(10000);
    assert.deepEqual(online(r.host), ['Bo']);
    again.say({ type: 'progress' });
    assert.deepEqual(r.inputs.at(-1), ['bob2', 'progress']);
});

test('held seats never lock a newcomer out of a full room', () => {
    const r = room({ holdMs: 180000 });
    const phones = ['Ann', 'Bo', 'Cy', 'Di'].map((name, i) => r.phone('dev' + i, name));
    r.wait(20000);
    phones.filter((_, i) => i !== 1).forEach(p => p.say({ type: 'hb' }));
    const eve = r.phone('dev9', 'Eve');
    assert.ok(!eve.got.some(m => m.type === 'rejected'));
    assert.deepEqual(online(r.host), ['Ann', 'Eve', 'Cy', 'Di']);
});

test('a phone host can tell whether a screen is watching', () => {
    const r = room();
    assert.equal(r.host.viewers, 0);
    const screen = r.phone('tv1', 'x', 'join_viewer');
    assert.equal(r.host.viewers, 1);
    screen.drop();
    assert.equal(r.host.viewers, 0);
});

test('a reload takes its own seat back, even while the old link still looks alive', () => {
    const r = room();
    const first = r.phone('ann1', 'Ann');
    const again = r.phone('ann1', 'Ann');          // same tab id, before anything noticed
    assert.ok(!again.got.some(m => m.type === 'rejected'));
    assert.deepEqual(r.host.roster().map(s => s.name), ['Ann']);
    again.say({ type: 'progress' });
    assert.deepEqual(r.inputs.at(-1), ['ann1', 'progress']);
    r.inputs.length = 0;
    first.say({ type: 'progress' });
    assert.equal(r.host.roster().length, 1, 'and the old page is no second player');
});
