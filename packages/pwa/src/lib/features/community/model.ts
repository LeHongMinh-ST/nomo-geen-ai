export type CommunityTab = 'dien-dan' | 'tin-tuc';
export type CommunityFilter = 'all' | 'rau-mau' | 'chan-nuoi' | 'thuy-san';
export type CommunityCategory = Exclude<CommunityFilter, 'all'>;

export interface CommunityPost {
	id: string;
	author: string;
	initial: string;
	meta: string;
	content: string;
	category: CommunityCategory;
	tags: readonly string[];
	imageLabel?: string;
	expertAnswer?: string;
}

export interface CommunityNewsItem {
	id: string;
	categoryLabel: string;
	timeLabel: string;
	title: string;
	description: string;
	imageLabel: string;
	imageClass: string;
}

export function filterCommunityPosts(
	posts: readonly CommunityPost[],
	filter: CommunityFilter,
): CommunityPost[] {
	return filter === 'all' ? [...posts] : posts.filter((post) => post.category === filter);
}
