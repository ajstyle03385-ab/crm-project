function BrandLogo({ branding, className = '', fallbackClassName = '', fallback }) {
  if (branding?.companyLogo) {
    return <img alt={`${branding.companyName || 'Company'} logo`} className={`object-contain ${className}`} src={branding.companyLogo} />
  }

  return <div className={fallbackClassName}>{fallback || (branding?.companyName || 'C').trim().charAt(0).toUpperCase()}</div>
}

export default BrandLogo
