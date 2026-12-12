export function BagIcon({className}:{className?:string}){
 return <svg aria-hidden="true" focusable="false" className={className} viewBox="0 0 14 16"
  width=".875em" height="1em" fill="none" stroke="currentColor" strokeWidth="2">
  <path d="M4 5V4a3 3 0 0 1 6 0v1"/>
  <rect x="1" y="5" width="12" height="10" rx="2"/>
 </svg>;
}

export default function Bag({count}:{count:number}){
 return <span aria-hidden="true" className="inline-flex items-center gap-[.3em] font-mono font-normal leading-none">
  {count>0&&<span className="relative top-[.125em]">{count}</span>}
  <BagIcon/>
 </span>;
}
