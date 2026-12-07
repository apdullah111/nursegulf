import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/inter';
import '@mantine/core/styles.css';
import './style.css';
import './exam.css';
import './motion.css';
import './scene/scene.css';
import { MantineProvider, createTheme } from '@mantine/core';
import { App } from './App';

const theme = createTheme({
  primaryColor: 'brand',
  colors: { brand: ['#e6f6f3','#c6ebe4','#9fdcd1','#72cbbd','#4bb9a8','#2dd4bf','#14b8a6','#0f766e','#0b625c','#084e49'] },
  fontFamily: 'Inter Variable, system-ui, sans-serif',
  headings: { fontFamily: 'Plus Jakarta Sans Variable, Inter Variable, sans-serif', fontWeight: '800' },
  defaultRadius: 'md',
});
createRoot(document.getElementById('root')!).render(<MantineProvider theme={theme} forceColorScheme="dark"><App /></MantineProvider>);
