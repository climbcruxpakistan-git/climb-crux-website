import { useState, useEffect } from 'react'
import { getTeam } from '../../lib/api'

const ArrowIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
)

export default function TeamContent({ initial }) {
  const [instructors, setInstructors] = useState(initial || [])

  useEffect(() => {
    let active = true
    getTeam()
      .then((team) => {
        if (active) setInstructors(team)
      })
      .catch(() => {})
    return () => { active = false }
  }, [])

  return (
    <>
      <section className="tm-hero">
        <div className="wrap">
          <p className="tm-eyebrow">Climb Crux · Islamabad</p>
          <h1 className="tm-title">The team.</h1>
          <p className="tm-lead">Certified climbing instructors and guides holding your rope on Margalla Hills, Islamabad.</p>
        </div>
      </section>

      <section className="section tm-listing">
        <div className="wrap">
          {instructors.length === 0 ? (
            <p className="tm-empty">Team profiles are being updated. Check back soon.</p>
          ) : (
            <div className="tm-grid">
              {instructors.map((i) => {
                const profileId = i.id || i._id
                return (
                  <a href={`/our-team/${profileId}/`} className="tm-card" key={profileId}>
                    <div className="tm-photo">
                      {i.photoUrl ? (
                        <img src={i.photoUrl} alt={i.name} loading="lazy" />
                      ) : (
                        <div className="placeholder-photo" style={{ '--ar': '4 / 5' }}>
                          <span className="tag">Instructor photo</span>
                        </div>
                      )}
                    </div>
                    <div className="tm-body">
                      <h2 className="tm-name">{i.name}</h2>
                      {i.role && <span className="tm-role">{i.role}</span>}
                      {i.bio && <p className="tm-bio">{i.bio}</p>}
                      <span className="tm-link">View profile <ArrowIcon /></span>
                    </div>
                  </a>
                )
              })}
            </div>
          )}
        </div>
      </section>
    </>
  )
}
