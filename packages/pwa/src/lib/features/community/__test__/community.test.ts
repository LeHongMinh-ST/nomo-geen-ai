import { describe, expect, it } from 'vitest';
import { communityFilters, communityPosts } from '../constants';
import { filterCommunityPosts } from '../model';

describe('community feed helpers', () => {
	it('trả về toàn bộ bài viết khi lọc Tất cả', () => {
		expect(filterCommunityPosts(communityPosts, 'all')).toHaveLength(communityPosts.length);
	});

	it('lọc đúng bài viết theo từng lĩnh vực', () => {
		expect(filterCommunityPosts(communityPosts, 'rau-mau').map((post) => post.id)).toEqual([
			'bau-cai-sau-to',
		]);
		expect(filterCommunityPosts(communityPosts, 'chan-nuoi').map((post) => post.id)).toEqual([
			'lon-con-tieu-chay',
		]);
		expect(filterCommunityPosts(communityPosts, 'thuy-san').map((post) => post.id)).toEqual([
			'ao-ca-duc',
		]);
	});

	it('có đủ 4 chip lọc và bài đầu tiên khớp mock', () => {
		expect(communityFilters.map((filter) => filter.label)).toEqual([
			'Tất cả',
			'Rau màu',
			'Chăn nuôi',
			'Thủy sản',
		]);
		expect(communityPosts[0]).toMatchObject({
			author: 'Chú Hùng',
			imageLabel: 'Ảnh luống bắp cải',
		});
	});
});
