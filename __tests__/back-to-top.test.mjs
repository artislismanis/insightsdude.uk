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

function walkMarkdown(dir) {
	const out = [];
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) out.push(...walkMarkdown(full));
		else if (entry.isFile() && entry.name.endsWith('.md')) out.push(full);
	}
	return out;
}

// Text with tags and punctuation removed, so markdown source and rendered HTML compare.
const normalize = (s) =>
	s
		.replace(/<[^>]*>/g, ' ')
		.replace(/[^a-z0-9]+/gi, '')
		.toLowerCase();

// Last paragraph of a markdown file's body (front matter removed), normalized.
const lastParagraph = (md) => {
	const body = md.replace(/^---[\s\S]*?\n---/, '').trim();
	return normalize(body.split(/\n\s*\n/).pop());
};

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

	it('the link comes after the last paragraph of the post body', () => {
		const sources = walkMarkdown(
			path.resolve(__dirname, '..', 'content', 'posts'),
		)
			.map((f) => lastParagraph(read(f)))
			.filter(Boolean);
		for (const p of posts) {
			const html = read(p);
			const before = normalize(html.slice(0, links(html)[0].index));
			const match = sources.find((s) => normalize(html).includes(s));
			expect(match, `no post source found for ${p}`).toBeDefined();
			expect(before, p).toContain(match);
		}
	});

	it('only post pages have the link', () => {
		const withLink = all.filter((p) => links(read(p)).length > 0);
		expect(withLink.sort()).toEqual([...posts].sort());
	});

	it('feed entries do not contain the link', () => {
		expect(read(path.join(sitePath, 'feed.xml'))).not.toContain('Back to top');
	});
});
