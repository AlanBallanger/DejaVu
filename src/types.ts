export type Status = 'seen' | 'wish'

export interface Movie {
  /** Identifiant TMDB ; négatif pour un film ajouté à la main, sans fiche. */
  id: number
  title: string
  originalTitle: string
  year: number | null
  /** Sortie française (AAAA-MM-JJ) si connue. */
  release: string | null
  poster: string | null
  backdrop: string | null
  genres: string[]
  runtime: number | null
  overview: string
  directors: string[]
  cast: string[]
  /** Date de récupération de la fiche complète ; 0 si seul le résumé de recherche est connu. */
  detailsAt: number
}

export interface Film extends Movie {
  status: Status
  watchedOn: string | null
  /** Note sur 10. */
  rating: number | null
  addedAt: number
  updatedAt: number
}
