import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const cases = defineCollection({
  loader: glob({ pattern: '**/cas-*.md', base: './src/content/cases' }),
  schema: z.object({
    title: z.string(),
    part: z.string(),
    section: z.string(),
  }),
});

const fiches = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/fiches' }),
  schema: z.object({
    title: z.string(),
    subtitle: z.string().optional(),
    part: z.enum(['Bactériologie', 'Bactériologie fondamentale', 'Infections gastro-intestinales bactériennes', 'Infections à Staphylococcus', 'Infections cutanées bactériennes', 'Infections urinaires', 'Virologie', 'Infections respiratoires virales', 'Infections virales du SNC', 'Infections bactériennes du SNC', 'Infections cutanées virales', 'Zoonoses virales', 'Zoonoses bactériennes', 'Techniques de diagnostic en virologie', 'Infections virales néonatales', "Infections de l'immunodéprimé et du greffé", 'Chimiothérapie antivirale', 'Infections associées aux soins', 'Infections ostéoarticulaires', 'IST et infections génitales', 'Infections bactériennes materno-fœtales', 'Infections respiratoires bactériennes', 'Vaccination et sérothérapie', 'Antibiotiques', 'Mix', 'Mycologie', 'Parasitologie', 'Autre']).default('Bactériologie'),
    order: z.number().default(99),
  }),
});

const blog = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    category: z.string().default('Article'),
    readingTime: z.number().default(5),
    draft: z.boolean().default(false),
    // date de dernière mise à jour (affichée « Mis à jour le … »)
    updated: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.date().optional()),
    // cas liés : mots-clés des cas (tags de l'index) ; fiches liées : identifiants de fiches
    keywords: z.preprocess((v) => v ?? [], z.array(z.string())).default([]),
    fiches: z.preprocess((v) => v ?? [], z.array(z.string())).default([]),
  }),
});

export const collections = { cases, fiches, blog };
