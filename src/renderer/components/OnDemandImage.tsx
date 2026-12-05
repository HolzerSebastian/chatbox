import { forwardRef, type ImgHTMLAttributes, useState } from 'react'
import { isRemoteResource } from '@/utils/remote-resource'

/** Keeps saved chat content from contacting external image hosts on mount. */
export const OnDemandImage = forwardRef<HTMLImageElement, ImgHTMLAttributes<HTMLImageElement>>(function OnDemandImage(
  { src, srcSet, ...props },
  ref
) {
  const [requested, setRequested] = useState<string>()
  // A changed source requires another explicit action; srcSet must not bypass the source gate.
  const requestKey = `${src ?? ''}\n${srcSet ?? ''}`
  const remote = isRemoteResource(src) || !!srcSet?.split(',').some((value) => isRemoteResource(value.trim()))
  if (remote && requested !== requestKey) {
    return (
      <button
        type="button"
        className="rounded border border-chatbox-border-primary bg-transparent px-3 py-2 cursor-pointer"
        onClick={() => setRequested(requestKey)}
      >
        Load external image{props.alt ? `: ${props.alt}` : ''}
      </button>
    )
  }
  return <img {...props} src={src} srcSet={srcSet} ref={ref} referrerPolicy="no-referrer" />
})
