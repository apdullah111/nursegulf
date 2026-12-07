import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/inter';
import '@mantine/core/styles.css';
import './style.css';
import './exam.css';
import './motion.css';
import './scene/scene.css';
import './hero/hero.css';
import { MantineProvider, createTheme } from '@mantine/core';
import { App } from './App';

const theme = createTheme({
  primaryColor: 'brand',
  colors: { brand: ['#e6f6f3','#c6ebe4','#9fdcd1','#72cbbd','#4bb9a8','#2dd4bf','#14b8a6','#0f766e','#0b625c','#084e49'] },
  fontFamily: 'Inter Variable, system-ui, sans-serif',
  headings: { fontFamily: 'Plus Jakarta Sans Variable, Inter Variable, sans-serif', fontWeight: '800' },
  defaultRadius: 'md',
  /* One closed set, the 4/8 grid the composed sites in this class use: 4, 8, 12, 16, 24, 32, 48, 64,
     96, 128. Mantine's default has no token above 32 and its xs is 10, so every section ended up with
     its own hand-picked pixel value. xs-xl keep their meaning (8-32) and the four larger steps are
     named so nothing new has to invent a number. */
  spacing: { xs: '8px', sm: '12px', md: '16px', lg: '24px', xl: '32px', '2xl': '48px', '3xl': '64px', '4xl': '96px', '5xl': '128px' } as any,
});
createRoot(document.getElementById('root')!).render(<MantineProvider theme={theme} forceColorScheme="dark"><App /></MantineProvider>);
