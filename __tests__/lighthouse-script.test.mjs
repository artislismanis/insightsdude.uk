import { spawn } from 'child_process';
import { once } from 'events';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'fs';
import { connect, createServer } from 'net';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

import { describe, it, expect, afterEach, vi } from 'vitest';

const closeBrowsers = vi.hoisted(() => vi.fn());
vi.mock('unlighthouse', () => ({
	useUnlighthouse: () => ({ worker: { cluster: { close: closeBrowsers } } }),
}));

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { scripts } = JSON.parse(
	readFileSync(path.join(root, 'package.json'), 'utf8'),
);
const script = path.join(root, 'scripts/lighthouse.mjs');
const realServe = path.join(root, 'node_modules/serve/build/main.js');
const runs = [];

// Runs `npm run lighthouse` in a scratch project: the real `serve` (after `delay` ms) and a stand-in audit.
function start({ exit = 0, delay = 0, hang = false } = {}) {
	const dir = mkdtempSync(path.join(os.tmpdir(), 'lighthouse-'));
	const bin = path.join(dir, 'node_modules/.bin');
	mkdirSync(bin, { recursive: true });
	mkdirSync(path.join(dir, '_site'));
	mkdirSync(path.join(dir, 'scripts'));
	writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts }));
	if (existsSync(script)) {
		writeFileSync(
			path.join(dir, 'scripts/lighthouse.mjs'),
			readFileSync(script),
		);
	}
	const standIn = (name, body) =>
		writeFileSync(path.join(bin, name), `#!/usr/bin/env node\n${body}`, {
			mode: 0o755,
		});
	standIn(
		'serve',
		`console.log('SERVE ' + process.pid);
		setTimeout(() => import(${JSON.stringify(realServe)}), ${delay});`,
	);
	const audit = `fetch(process.argv[3]).then(() => {
		console.log('AUDIT ' + process.pid);
		${hang ? 'setTimeout(() => {}, 20000);' : `process.exit(${exit});`}
	});`;
	standIn('unlighthouse-ci', audit);
	standIn('unlighthouse', audit);
	const child = spawn('npm', ['run', 'lighthouse'], { cwd: dir });
	const run = { child, dir, output: '' };
	child.stdout.on('data', (chunk) => (run.output += chunk));
	child.stderr.on('data', (chunk) => (run.output += chunk));
	run.done = once(child, 'exit').then(([code]) => code);
	runs.push(run);
	return run;
}

const ignoreGone = (action) => {
	try {
		return action();
	} catch (error) {
		if (error.code !== 'ESRCH' && error.code !== 'ENOENT') throw error;
	}
};

const parentOf = (pid) =>
	ignoreGone(() =>
		Number(
			readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ')[1],
		),
	);

// A process and everything it started: what Ctrl+C signals.
const tree = (pid) => [
	pid,
	...readdirSync('/proc')
		.filter((name) => /^\d+$/.test(name) && parentOf(name) === pid)
		.flatMap((name) => tree(Number(name))),
];

const signal = (pid, name) => ignoreGone(() => process.kill(pid, name));

const portTaken = () =>
	new Promise((resolve) => {
		const socket = connect(9999, 'localhost');
		socket.on('error', () => resolve(false));
		socket.on('connect', () => {
			socket.destroy();
			resolve(true);
		});
	});

const until = (check) => expect.poll(check, { timeout: 10_000 }).toBe(true);
const printed = (run, text) => until(() => run.output.includes(text));
const portFree = () => until(async () => !(await portTaken()));

afterEach(async () => {
	for (const run of runs.splice(0)) {
		for (const [, pid] of run.output.matchAll(/(?:SERVE|AUDIT) (\d+)/g)) {
			signal(Number(pid), 'SIGKILL');
		}
		rmSync(run.dir, { recursive: true, force: true });
	}
	await portFree();
});

// Seeded, so a failing case can be run again.
let seed = 132;
const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;

describe('unlighthouse.config.mjs', () => {
	it('closes the browsers before the audit can exit', async () => {
		let closed = false;
		closeBrowsers.mockImplementation(async () => {
			await new Promise(setImmediate);
			closed = true;
		});
		const { default: config } = await import('../unlighthouse.config.mjs');
		await config.hooks?.['worker-finished']();
		expect(closed).toBe(true);
	});
});

describe('npm run lighthouse', { timeout: 60_000 }, () => {
	it.each([0, 1])(
		'exits %i with the audit and stops the server',
		async (exit) => {
			const run = start({ exit });
			expect(await run.done).toBe(exit);
			await printed(run, 'AUDIT');
			expect(await portTaken()).toBe(false);
		},
	);

	it('waits for a slow server', async () => {
		expect(await start({ delay: 4000 }).done).toBe(0);
	});

	it('audits nothing when the port is taken', async () => {
		const other = createServer((socket) => socket.end()).listen(9999);
		await once(other, 'listening');
		const run = start();
		expect(await run.done).not.toBe(0);
		expect(run.output).not.toContain('AUDIT');
		other.close();
		await once(other, 'close');
	});

	it('leaves no server, however it ends', async () => {
		const endings = ['exit', 'SIGINT', 'SIGTERM', 'SIGHUP', 'SIGKILL'];
		for (let i = 0; i < 15; i++) {
			const ending = endings[i < endings.length ? i : pick(endings.length)];
			const run = start({
				exit: pick(3),
				delay: pick(300),
				hang: ending !== 'exit',
			});
			if (ending === 'SIGKILL') {
				// Kill the script alone: it gets no chance to clean up.
				await until(() => /AUDIT \d+/.test(run.output));
				const audit = Number(run.output.match(/AUDIT (\d+)/)[1]);
				signal(parentOf(audit), 'SIGKILL');
			} else if (ending !== 'exit') {
				// Either before the server is up or during the audit.
				await printed(run, pick(2) ? 'AUDIT' : 'SERVE');
				for (const pid of tree(run.child.pid)) signal(pid, ending);
			}
			await run.done;
			await portFree();
		}
	});

	it('starts its server again on every run straight after another', async () => {
		for (let i = 0; i < 8; i++) {
			const exit = pick(3);
			const run = start({ exit, delay: pick(300) });
			expect(await run.done).toBe(exit);
			await printed(run, 'AUDIT');
		}
	});
});
