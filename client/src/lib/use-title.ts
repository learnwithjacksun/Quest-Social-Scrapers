import { useEffect } from 'react'

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Social Scraper API` : 'Social Scraper API'
  }, [title])
}
