import { spawn } from 'child_process';

const PORT = 9999;

// Stops the server if this script is killed before it can do so itself.
const STOP_WITH_PARENT =
	'data:text/javascript,process.on("disconnect",()=>process.exit())';

const server = spawn(
	process.execPath,
	[
		'--import',
		STOP_WITH_PARENT,
		'node_modules/.bin/serve',
		'_site',
		'-p',
		String(PORT),
		'--no-request-logging',
	],
	{ stdio: ['ignore', 'pipe', 'inherit', 'ipc'] },
);

let audit;
let interrupted = false;
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
	process.once(signal, () => {
		interrupted = true;
		server.kill('SIGKILL');
		audit?.kill(signal);
	});
}

// `serve` moves to a free port if ours is taken, so read back the one it got.
const listening = await new Promise((resolve) => {
	let output = '';
	server.stdout.on('data', (chunk) => {
		process.stdout.write(chunk);
		output += chunk;
		const port = output.match(/Accepting connections at \S+:(\d+)/)?.[1];
		if (port) resolve(Number(port) === PORT);
	});
	server.on('exit', () => resolve(false));
});

let code = 1;
if (listening && !interrupted) {
	audit = spawn(
		process.execPath,
		[
			'node_modules/.bin/unlighthouse-ci',
			'--site',
			`http://localhost:${PORT}`,
			'--build-static',
		],
		{ stdio: 'inherit' },
	);
	code = await new Promise((resolve) =>
		audit.on('exit', (status) => resolve(status ?? 1)),
	);
} else if (!interrupted) {
	console.error(
		`Could not serve _site on port ${PORT}, so nothing was audited.`,
	);
}

server.kill('SIGKILL');
process.exitCode = interrupted ? 1 : code;
