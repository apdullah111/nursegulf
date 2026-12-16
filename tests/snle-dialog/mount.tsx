import React from 'react';
import { createRoot } from 'react-dom/client';
import { SnleExam } from '../../src/SnleExam';
import type { Item } from '../../src/bank';
import type { ExamState } from '../../src/Exam';

const items: Item[] = [1, 2].map(number => ({
  id: `fixture-${number}`, track: 'gulf', section: 'adult', topic: 'Fixture',
  difficulty: 'test', itemType: 'mcq', rawType: 'mcq', stem: `Fixture question ${number}: background marker`,
  options: ['Fixture option A', 'Fixture option B', 'Fixture option C', 'Fixture option D'],
  correctIndex: 0, correctIndices: [0], explanationCorrect: '', wrongExplanations: {},
  keyPoint: '', interaction: null, tags: [],
}));
const state: ExamState = {
  key: 'fixture', track: 'gulf', title: 'Fixture', itemIds: items.map(item => item.id), index: 0,
  answers: {}, flags: {}, startedAt: Date.now(), deadline: Date.now() + 60 * 60000,
  breakUsed: false, phase: 'exam', part: 0, shell: 'snle',
};
createRoot(document.getElementById('fixture')!).render(
  <SnleExam bank={{ items, cases: [], loaded: [], errors: [], disclaimer: '', title: 'Fixture' }} initial={state} onPersist={() => {}}
    onFinish={() => { throw new Error('The test must not submit a mock'); }}
    onExit={() => { throw new Error('The test must not abandon a mock'); }} />,
);
