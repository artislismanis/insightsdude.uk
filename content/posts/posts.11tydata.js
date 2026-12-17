export default {
	tags: ['posts'],
	layout: 'post-back-to-top.njk',
	permalink: function (data) {
		return `/posts/${data.slug || this.slugify(data.title)}/`;
	},
};
