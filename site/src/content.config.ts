import { defineCollection } from 'astro:content';
import { docsLoader } from '@astrojs/starlight/loaders';
import { docsSchema } from '@astrojs/starlight/schema';
import { z } from 'astro/zod';

// Each page also says which part of the site it is in, shown above its title.
export const collections = {
	docs: defineCollection({
		loader: docsLoader(),
		schema: docsSchema({ extend: z.object({ kind: z.string().optional(), tag: z.string().optional(), markdown: z.string().optional() }) }),
	}),
};
