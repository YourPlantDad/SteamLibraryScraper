// Drives the menu as if at a keyboard, by faking the TTY flags in a child process, and prints what
// a terminal would have shown with every screen clear marked. For checking by eye after a change
// to the menu flow: node test/manual/tty-session.mjs
// It never answers "y" to store details and never picks an option that scrapes or writes notes,
// so it makes no network request. It does rewrite the CSV export from the newest scrape.
import { spawn } from 'node:child_process';
import path from 'node:path';

const appDir = path.resolve(import.meta.dirname, '..', '..');
const boot = "process.stdin.isTTY=true;process.stdout.isTTY=true;process.stdout.columns=100;process.stdout.rows=30;await import('./src/main.ts')";
const child = spawn(process.execPath, ['--input-type=module', '-e', boot], { cwd: appDir, stdio: ['pipe', 'pipe', 'inherit'] });
const closed = new Promise(resolve => child.on('close', resolve));
const ESC = String.fromCharCode(27);
let out = '';
let mark = 0;
child.stdout.on('data', chunk => { out += chunk.toString(); });

function waitFor(text) {
    return new Promise((resolve, reject) => {
        const started = Date.now();
        const timer = setInterval(() => {
            const at = out.indexOf(text, mark);
            if (at >= 0) {
                mark = at + text.length;
                clearInterval(timer);
                resolve();
            } else if (Date.now() - started > 8000) {
                clearInterval(timer);
                reject(new Error(`timed out waiting for: ${text}`));
            }
        }, 20);
    });
}

// [text to wait for, keys to send once it has appeared]
const steps = [
    ['Enter choice (1-5): ', '2\r'],
    ['Enter choice (1-4): ', '9\r'],
    ['Invalid choice.', ''],
    ['Enter choice (1-4): ', '1\r'],
    ['(y/n): ', 'n\r'],
    ['Press Enter to go back to the menu...', '\r'],
    ['Enter choice (1-5): ', '4\r'],
    ['keep the current one): ', '\r'],
    ['Press Enter to go back to the menu...', '\r'],
    ['Enter choice (1-5): ', '5\r'],
    ['Bye!', ''],
];
try {
    for (const [expected, keys] of steps) {
        await waitFor(expected);
        if (keys) child.stdin.write(keys);
    }
} catch (error) {
    console.log('SESSION FAILED:', error.message);
    child.kill();
}
const code = await closed;
// console.clear() on a terminal: cursor to the top left, then erase downwards.
const CLEAR = `${ESC}[1;1H${ESC}[0J`;
const clears = out.split(CLEAR).length - 1;
const shown = out
    .split(CLEAR).join('\n<<< SCREEN CLEARED >>>\n')
    .replace(new RegExp(`${ESC.replace('[', '\[')}\[[0-9;]*[A-Za-z]`, 'g'), '')
    .replace(/\r/g, '');
console.log(shown);
console.log(`=== exit code ${code} | screen cleared ${clears} times`);
