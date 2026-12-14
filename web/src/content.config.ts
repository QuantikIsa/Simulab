import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const simulations = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/simulations' }),
  schema: z.object({
    title: z.string(),
    fileName: z.string(),
    processName: z.string(),
    description: z.string(),
    techStack: z.array(z.string()),
    status: z.enum(['COMPLETED', 'IN PROGRESS', 'EXPERIMENTAL']).default('COMPLETED'),
    accentClass: z.string().default('bg-rosy-brown'),
    repoPath: z.string(),
    order: z.number().default(1),
  }),
});

export const collections = { simulations };
