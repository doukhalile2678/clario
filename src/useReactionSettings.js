import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import { readSettings } from './reactions.js'

const COLUMNS = 'reaction_choices, reaction_labels, reaction_screen'

/**
 * Réglages des réactions d'une salle (réactions proposées, emojis ou mots, écran projeté).
 * Lus au chargement, puis à chaque reload() (signal « room » du prof) et, si pollMs, de
 * temps en temps (secours si le signal est manqué). save() : vérifié par le serveur
 * (set_room_reactions, prof de la salle seulement) ; l'écran change tout de suite et
 * revient en arrière si le serveur refuse. Renvoie un message d'erreur, ou null.
 */
export default function useReactionSettings(roomId, { pollMs = 0, initial = null } = {}) {
  const [settings, setSettings] = useState(() => readSettings(initial))
  const [loaded, setLoaded] = useState(false)
  const saving = useRef(0)
  const current = useRef(settings)
  current.current = settings

  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('rooms').select(COLUMNS).eq('id', roomId).maybeSingle()
    if (error || !data || saving.current > 0) return
    setSettings(readSettings(data))
    setLoaded(true)
  }, [roomId])

  useEffect(() => {
    reload()
    if (!pollMs) return undefined
    const timer = setInterval(reload, pollMs)
    const onVisible = () => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [reload, pollMs])

  const save = useCallback(async (next) => {
    const before = current.current
    setSettings(next)
    saving.current += 1
    const { data, error } = await supabase.rpc('set_room_reactions', {
      p_room_id: roomId, p_choices: next.choices, p_labels: next.labels, p_screen: next.screen,
    })
    saving.current -= 1
    if (error) {
      setSettings(before)
      return error.message
    }
    if (data) setSettings(readSettings(data))
    return null
  }, [roomId])

  return { settings, loaded, reload, save }
}
