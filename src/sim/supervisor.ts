/**
 * The nurse in charge is a character inside the scenario, not a credential on the page.
 *
 * She exists so that escalation has somewhere to go: a trainee who is told to "call for help"
 * and has nobody to call learns the instruction but not the act. She is fiction in exactly the
 * same way the patient is fiction, and the prebrief says so once, plainly.
 *
 * She must never appear outside the simulation: not in the section copy, not in the credits,
 * not as a "reviewed by" line. Inside the bay she is real; outside it she does not exist.
 */

export type CallOption = {
  id: string;
  /** what the trainee says */
  say: string;
  /** true when the words carry the information the person on the other end needs */
  carries: boolean;
};

export const SUPERVISOR = {
  name: 'Nadia',
  role: 'Nurse in charge, ICU',
  /** the fiction notice, used in the prebrief and on the call panel itself */
  fiction: 'Nadia is part of the simulation, like the patient. She is not a real person.',
  callLabel: 'Call Nadia',
  /** what she says before the trainee has said anything */
  opening:
    'Bed 4, go ahead. Tell me what you are seeing, and tell me what you need from me.',

  options: [
    {
      id: 'sbar',
      say: 'Bed 4, septic shock from pneumonia. MAP 55 on 4 litres of oxygen, lactate 3.8 and rising, urine 15 mL in two hours. He needs more than I can do on my own. Can you come?',
      carries: true,
    },
    {
      id: 'vague',
      say: 'He doesn\u2019t look right. Can you come and look?',
      carries: false,
    },
    {
      id: 'deflect',
      say: 'What do you want me to do?',
      carries: false,
    },
  ] as CallOption[],

  /** said when the words carried the picture */
  accepts: [
    'That is what I needed to hear: the number, the trend, and what you have running. Keep titrating to a MAP of 65 and finish the fluid if it is not in. I am on my way to you.',
  ],

  /** said when the words did not carry the picture: she asks the question back */
  asksBack: [
    'I am coming, but give me the picture while I walk. What is his MAP, what is his lactate doing, and what have you got running?',
    'I will help you decide, but I need your read first. Pressure, lactate, and what is running.',
  ],

  /** said when the patient is already at target: calling early is never punished */
  alreadyStable:
    'Pressure is at target and the lactate is coming down, so you have him for now. Call me the moment the MAP drops below 65 or the lactate turns back up.',
} as const;

export const FICTION_NOTICE =
  'The nurse in charge in this scenario is part of the simulation, like the patient is.';
