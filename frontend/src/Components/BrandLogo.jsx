import { useState } from 'react'

function BrandLogo({ branding, className = '', fallbackClassName = '', fallback }) {
  const [imageFailed, setImageFailed] = useState(false)
  const logoSrc = branding?.companyLogo || '/nawaz-logo.png'

  if (!imageFailed && logoSrc) {
    return (
      <img
        alt={`${branding?.companyName || 'Nawaz Group'} logo`}
        className={`object-contain ${className}`}
        src={logoSrc}
        onError={() => setImageFailed(true)}
      />
    )
  }

  return <div className={fallbackClassName}>{fallback || (branding?.companyName || 'N').trim().charAt(0).toUpperCase()}</div>
}

export default BrandLogo
