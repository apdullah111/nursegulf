export declare function seedOf(id: string): number;
export declare function orderOf(id: string, n: number): number[];
export declare function shuffleCollection<T extends { id: string; options?: string[]; correct?: number }>(items: T[]): T[];
