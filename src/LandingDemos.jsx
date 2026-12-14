import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { MotionConfig } from 'framer-motion'
import LostRing from './LostRing.jsx'
import QuestionWall from './QuestionWall.jsx'
import ThemesPanel from './ThemesPanel.jsx'
import FloatLayer, { useFloats, newReactionEmojis } from './FloatLayer.jsx'
import useDemoSimulation from './useDemoSimulation.js'
import useInView from './useInView.js'
import { rankThemes, questionTags, splitThemes } from './themeUtils.js'

// Largeur « réelle » de l'écran affiché, réduit à la largeur de la carte comme une capture
const SCREEN_W = 720

/**
 * Fenêtre de navigateur (3 points gris) contenant un écran prof clair, mis à l'échelle.
 * La hauteur suit le contenu (jamais coupé) et ne fait que grandir, pour éviter les sauts.
 */
function BrowserFrame({ label, minHeight, children }) {
  const viewport = useRef(null)
  const screen = useRef(null)
  const [scale, setScale] = useState(0.6)
  const [screenH, setScreenH] = useState(minHeight)
  // L'écran de démo est réduit avec transform: scale() : framer-motion doit mesurer
  // les positions dans l'espace non réduit pour que les cartes glissent au bon endroit
  const scaleRef = useRef(scale)
  scaleRef.current = scale
  const toScreenPoint = useCallback((p) => ({ x: p.x / scaleRef.current, y: p.y / scaleRef.current }), [])

  useLayoutEffect(() => {
    const vp = viewport.current
    const sc = screen.current
    if (!vp || !sc) return
    const update = () => {
      setScale(vp.clientWidth / SCREEN_W)
      setScreenH((h) => Math.max(h, sc.offsetHeight))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(vp)
    observer.observe(sc)
    return () => observer.disconnect()
  }, [])

  return (
    <div className="bf" role="img" aria-label={label}>
      <div className="bf-bar" aria-hidden="true">
        <i /><i /><i />
        <span className="bf-url">clario-plum.vercel.app/prof</span>
      </div>
      <div className="bf-viewport" ref={viewport} style={{ height: screenH * scale }}>
        <div
          ref={screen}
          className="bf-screen prof-theme"
          aria-hidden="true"
          style={{ width: SCREEN_W, minHeight: screenH, transform: `scale(${scale})` }}
        >
          <MotionConfig transformPagePoint={toScreenPoint}>{children}</MotionConfig>
        </div>
      </div>
    </div>
  )
}

/** Carte sombre qui ne lance sa simulation que lorsqu'elle est visible. */
function DemoCard({ children }) {
  const ref = useRef(null)
  const active = useInView(ref, 0.25)
  return <div className="ld-visual" ref={ref}>{children(active)}</div>
}

// ---------- Bloc 1 : la vraie jauge ----------
function RingScreen({ active }) {
  const { lost, total } = useDemoSimulation('ring', active)
  return (
    <BrowserFrame label="Démo de la jauge : part des étudiants perdus en direct" minHeight={500}>
      <div className="demo-ring course-ring">
        <LostRing lost={lost} total={total} />
      </div>
    </BrowserFrame>
  )
}

// ---------- Bloc 2 : le vrai mur des questions ----------
function WallScreen({ active }) {
  const { questions, reactions, reduced } = useDemoSimulation('wall', active)
  const { items, spawn, done } = useFloats()
  const prev = useRef(null)

  // Même détection que l'écran prof : compteurs qui augmentent → emojis qui flottent (sans son)
  useEffect(() => {
    const before = prev.current
    prev.current = reactions
    if (!before || reduced) return
    const fresh = newReactionEmojis(before, reactions)
    if (fresh.length) spawn(fresh)
  }, [reactions, reduced, spawn])

  return (
    <BrowserFrame label="Démo du mur des questions : les questions les plus partagées remontent" minHeight={560}>
      <div className="demo-wall">
        <QuestionWall questions={questions} reactions={reactions} />
        <FloatLayer items={items} onDone={done} contained />
      </div>
    </BrowserFrame>
  )
}

// ---------- Bloc 3 : le vrai effet d'analyse ----------
function AnalysisScreen({ active }) {
  const { questions, reactions, themes, phase, cycle } = useDemoSimulation('analysis', active)
  const ranked = useMemo(() => rankThemes(themes, reactions), [themes, reactions])
  const split = useMemo(() => splitThemes(themes), [themes])
  const tags = useMemo(
    () => (phase === 'revealing' || phase === 'done' ? questionTags(ranked, split.organisation, split.offTopic) : {}),
    [phase, ranked, split],
  )
  const offQuestions = useMemo(() => questions.filter((q) => split.offTopic.includes(q.id)), [questions, split])
  const scanning = phase === 'scanning'
  const showPanel = phase === 'done'

  return (
    <BrowserFrame label="Démo de l'analyse IA : les questions sont regroupées par thème" minHeight={560}>
      <div className={`demo-analysis${showPanel ? ' with-panel' : ''}`}>
        <QuestionWall
          questions={questions}
          reactions={reactions}
          scanning={scanning}
          revealing={phase === 'revealing'}
          tags={tags}
          action={
            <span className="ai-button demo-ai-button">
              {scanning ? 'Analyse en cours…' : '✦ Analyser avec l’IA'}
            </span>
          }
        />
        {showPanel && <ThemesPanel key={cycle} ranked={ranked} offQuestions={offQuestions} analysing={false} onAnalyse={() => {}} />}
      </div>
    </BrowserFrame>
  )
}

export function RingDemo() {
  return <DemoCard>{(active) => <RingScreen active={active} />}</DemoCard>
}
export function WallDemo() {
  return <DemoCard>{(active) => <WallScreen active={active} />}</DemoCard>
}
export function AnalysisDemo() {
  return <DemoCard>{(active) => <AnalysisScreen active={active} />}</DemoCard>
}
