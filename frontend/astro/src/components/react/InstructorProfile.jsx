import { useState, useEffect } from 'react'
import { getTeam } from '../../lib/api'

function jsonParse(str) {
  try { return str ? JSON.parse(str) : null } catch { return null }
}

/* Profile copy is authored as plain text in the admin. Blank lines separate
   paragraphs, and lines that start with a dash are list items — render both
   properly instead of dumping raw "- " bullets into a paragraph. */
const BULLET = /^[-•*]\s+/

function blocksOf(text) {
  return (text || '')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
}

function listItems(block) {
  return block
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => BULLET.test(line))
    .map((line) => line.replace(BULLET, ''))
}

function isListBlock(block) {
  const lines = block.split('\n').map((l) => l.trim()).filter(Boolean)
  return lines.length > 0 && lines.every((line) => BULLET.test(line))
}

function RichText({ text }) {
  const blocks = blocksOf(text)
  if (!blocks.length) return null
  return blocks.map((block, i) =>
    isListBlock(block) ? (
      <ul className="tp-list" key={i}>
        {listItems(block).map((item, j) => <li key={j}>{item}</li>)}
      </ul>
    ) : (
      <p className="tp-text" key={i}>{block}</p>
    )
  )
}

/* Experience entries are saved as a list from the admin, but older profiles
   hold one blob of text — normalise both into a list of lines. */
function asItems(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean)
  return (value || '')
    .split('\n')
    .map((line) => line.replace(BULLET, '').trim())
    .filter(Boolean)
}

const ArrowLeft = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M19 12H5M12 19l-7-7 7-7" />
  </svg>
)

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
)

const InstagramIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" stroke="none" />
  </svg>
)

const ExternalIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 3h7v7M21 3l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
  </svg>
)

export default function InstructorProfile({ id, initialInstructor }) {
  const parsedInitial = jsonParse(initialInstructor)
  const [instructor, setInstructor] = useState(parsedInitial)
  const [loading, setLoading] = useState(!parsedInitial)

  useEffect(() => {
    if (parsedInitial) {
      // Background refresh without loading state
      getTeam()
        .then((members) => {
          const found = members.find((m) => (m.id || m._id) === id)
          if (found) setInstructor(found)
        })
        .catch(() => {})
      return
    }
    getTeam()
      .then((members) => {
        const found = members.find((m) => (m.id || m._id) === id)
        setInstructor(found || null)
      })
      .catch(() => setInstructor(null))
      .finally(() => setLoading(false))
  }, [id])

  if (loading) {
    return (
      <section className="section" style={{ textAlign: 'center' }}>
        <p style={{ color: 'var(--stone)' }}>Loading profile…</p>
      </section>
    )
  }

  if (!instructor) {
    return (
      <section className="section" style={{ textAlign: 'center' }}>
        <h2>Instructor not found</h2>
        <a href="/our-team/" className="btn btn-outline" style={{ marginTop: 16 }}>← Back to team</a>
      </section>
    )
  }

  const certifications = Array.isArray(instructor.certifications) ? instructor.certifications.filter(Boolean) : []
  const coachingItems = asItems(instructor.coachingItems && instructor.coachingItems.length ? instructor.coachingItems : instructor.coachingExperience)
  const climbingItems = asItems(instructor.climbingItems && instructor.climbingItems.length ? instructor.climbingItems : instructor.experience)
  const hasDetails = instructor.visionMission || coachingItems.length > 0 || climbingItems.length > 0 || certifications.length > 0

  return (
    <>
      <section className="tp-hero">
        <div className="wrap">
          <a href="/our-team/" className="tp-back"><ArrowLeft /> All instructors</a>

          <div className="tp-hero-grid">
            <figure className="tp-photo">
              {instructor.photoUrl ? (
                <img src={instructor.photoUrl} alt={instructor.name} loading="eager" />
              ) : (
                <div className="placeholder-photo tp-photo-empty">
                  <span className="tag">Instructor photo</span>
                </div>
              )}
            </figure>

            <div className="tp-intro">
              <h1 className="tp-name">{instructor.name}</h1>
              {instructor.role && <p className="tp-role">{instructor.role}</p>}
              {instructor.bio && <p className="tp-bio">{instructor.bio}</p>}

              <div className="tp-actions">
                {instructor.instagram && (
                  <a href={instructor.instagram} target="_blank" rel="noreferrer" className="tp-chip-link">
                    <InstagramIcon /> Instagram
                  </a>
                )}
                {instructor.climbingProfile && (
                  <a href={instructor.climbingProfile} target="_blank" rel="noreferrer" className="tp-chip-link">
                    <ExternalIcon /> Climbing profile
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>

        <svg className="cliff-edge" viewBox="0 0 1440 56" preserveAspectRatio="none" style={{ display: 'block', width: '100%', height: 40 }}>
          <path d="M0 56V33.6C142.9 41.8 299.6 47.5 446 49.2 617.5 51.2 758.3 42.4 899 33.6 1025.6 25.8 1152.3 18 1440 37.6V56z" fill="var(--chalk)" />
          <path d="M0 56V44.8c96-8 205-13.6 307-14.8 151-1.8 297 4.6 443 11 130 5.6 260 11.2 400 10 108-.8 200-4.2 290-8.8v25.6z" fill="var(--chalk)" opacity="0.6" />
        </svg>
      </section>

      <section className="section tp-body">
        <div className="wrap">
          <div className="tp-main">
            {instructor.visionMission && (
              <article className="tp-card tp-card--vision">
                <h2 className="tp-card-title">Vision &amp; Mission</h2>
                <RichText text={instructor.visionMission} />
              </article>
            )}

            {coachingItems.length > 0 && (
              <article className="tp-card">
                <h2 className="tp-card-title">Coaching Experience</h2>
                <ul className="tp-list">
                  {coachingItems.map((item, i) => <li key={i}>{item}</li>)}
                </ul>
              </article>
            )}

            {climbingItems.length > 0 && (
              <article className="tp-card">
                <h2 className="tp-card-title">Climbing Experience</h2>
                <ul className="tp-list">
                  {climbingItems.map((item, i) => <li key={i}>{item}</li>)}
                </ul>
              </article>
            )}

            {certifications.length > 0 && (
              <article className="tp-card tp-card--certs">
                <h2 className="tp-card-title">Certifications</h2>
                <ul className="tp-certs">
                  {certifications.map((cert, i) => (
                    <li className="tp-cert" key={i}>
                      <span className="tp-cert-tick"><CheckIcon /></span>
                      {cert}
                    </li>
                  ))}
                </ul>
              </article>
            )}

            {!hasDetails && (
              <p className="tp-text">This instructor's profile is being updated. Check back soon.</p>
            )}
          </div>

        </div>
      </section>
    </>
  )
}
