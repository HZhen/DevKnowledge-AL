declare module 'segmentit' {
  export class Segment {
    use(modules: unknown): void
    loadDict(dicts: unknown): void
    loadSynonymDict(synonyms: unknown): void
    loadStopwordDict(stopwords: unknown): void
    doSegment(
      text: string,
      options?: {
        simple?: boolean
        stripPunctuation?: boolean
        convertSynonym?: boolean
        stripStopword?: boolean
      }
    ): unknown
  }

  export function useDefault(segment: Segment): Segment
}
