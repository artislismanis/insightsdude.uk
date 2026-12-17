/**
 * 'Back to top' link on blog posts (overrides/layouts/post-back-to-top.njk).
 *
 * The theme's script bundle also contains the text, so these tests inspect
 * HTML pages only. The minifier strips attribute quotes, so patterns allow both.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { describe, it, expect } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sitePath = path.resolve(__dirname, '..', '_site');

const LINK =
	/<a\s[^>]*href=["']?([^"'\s>]*)["']?[^>]*>\s*Back to top\s*<\/a>/gi;

function walkHtml(dir) {
	const out = [];
	if (!fs.existsSync(dir)) return out;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) out.push(...walkHtml(full));
		else if (entry.isFile() && entry.name.endsWith('.html')) out.push(full);
	}
	return out;
}

const read = (p) => fs.readFileSync(p, 'utf8');
const links = (html) => [...html.matchAll(LINK)];

describe('back to top link', () => {
	const all = walkHtml(sitePath);
	const posts = walkHtml(path.join(sitePath, 'posts')).filter(
		(p) =>
			path.basename(p) === 'index.html' &&
			path.dirname(p) !== path.join(sitePath, 'posts'),
	);

	it('finds built post pages', () => {
		expect(posts.length).toBeGreaterThan(0);
	});

	it('every post has exactly one link, to #, inside <main>', () => {
		for (const p of posts) {
			const html = read(p);
			const found = links(html);
			expect(found, p).toHaveLength(1);
			expect(found[0][1], p).toBe('#');
			const main = html.search(/<main[\s>]/i);
			const mainEnd = html.search(/<\/main>/i);
			expect(found[0].index, p).toBeGreaterThan(main);
			expect(found[0].index, p).toBeLessThan(mainEnd);
		}
	});

	it('the post body sits between the metadata list and the link', () => {
		for (const p of posts) {
			const html = read(p);
			const meta = /class="?post-metadata"?[^>]*>[\s\S]*?<\/ul>/i.exec(html);
			expect(meta, `no metadata list in ${p}`).not.toBeNull();
			const start = meta.index + meta[0].length;
			const end = links(html)[0].index;
			// With the link above the body, nothing but markup lies in between.
			const body = html.slice(start, end);
			expect(end, p).toBeGreaterThan(start);
			// Whatever the body is (text, image, embed), something precedes the
			// link's own wrapper.
			const rest = body
				.replace(/<p class="?back-to-top-link"?>\s*$/i, '')
				.trim();
			expect(rest.length, `no body before the link in ${p}`).toBeGreaterThan(0);
		}
	});

	it('nothing but previous/next links and comments follows the link', () => {
		for (const p of posts) {
			const html = read(p);
			const link = links(html)[0];
			const after = html
				.slice(link.index + link[0].length, html.search(/<\/main>/i))
				.replace(/<ul class="?links-nextprev"?[\s\S]*?<\/ul>/i, '')
				.replace(/<section class="?comments"?[\s\S]*?<\/section>/i, '')
				.trim();
			// Only markup may remain: no text outside tags.
			expect(after, `content after the link in ${p}`).toMatch(
				/^(?:<[^<>]*>\s*)*$/,
			);
		}
	});

	it('only post pages have the link', () => {
		const withLink = all.filter((p) => links(read(p)).length > 0);
		expect(withLink.sort()).toEqual([...posts].sort());
	});

	it('feed entries do not contain the link', () => {
		expect(read(path.join(sitePath, 'feed.xml'))).not.toMatch(
			/back-to-top-link/,
		);
	});
});
