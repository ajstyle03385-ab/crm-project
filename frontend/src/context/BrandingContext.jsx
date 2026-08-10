/* oxlint-disable react/only-export-components -- provider and its hook intentionally share one context module */
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { getPublicSettings } from '../services/crmApi'

const defaults = {
  companyName: 'Nexora Estates',
  companyPhone: '',
  companyEmail: '',
  companyAddress: '',
  companyLogo: '',
  currency: 'PKR',
  timezone: 'Asia/Karachi',
}

const BrandingContext = createContext({ branding: defaults, updateBranding: () => {} })

function readCachedBranding() {
  try {
    return { ...defaults, ...JSON.parse(window.localStorage.getItem('crm_branding') || '{}') }
  } catch {
    return defaults
  }
}

export function BrandingProvider({ children }) {
  const [branding, setBranding] = useState(readCachedBranding)

  useEffect(() => {
    getPublicSettings()
      .then(({ settings }) => setBranding((current) => ({ ...current, ...settings })))
      .catch(() => {})
  }, [])

  useEffect(() => {
    const syncFromAnotherTab = (event) => {
      if (event.key === 'crm_branding') setBranding(readCachedBranding())
    }
    window.addEventListener('storage', syncFromAnotherTab)
    return () => window.removeEventListener('storage', syncFromAnotherTab)
  }, [])

  useEffect(() => {
    document.title = `${branding.companyName || defaults.companyName} CRM`
    let favicon = document.querySelector("link[rel='icon']")
    if (!favicon) {
      favicon = document.createElement('link')
      favicon.rel = 'icon'
      document.head.appendChild(favicon)
    }
    favicon.href = branding.companyLogo || '/favicon.svg'
    window.localStorage.setItem('crm_branding', JSON.stringify(branding))
  }, [branding])

  const value = useMemo(() => ({
    branding,
    updateBranding: (settings) => setBranding((current) => ({ ...current, ...settings })),
  }), [branding])

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>
}

export const useBranding = () => useContext(BrandingContext)
