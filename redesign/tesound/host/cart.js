// Mount once beside TSBuy and TSBag. The drawer displays retail estimates.
// /cart remains responsible for discounts, delivery, tax and checkout quotes.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getStore, setStore, useStore } from './src/TSCore.tsx'
import catalog from '../../../lib/catalog.json'
import pictures from '../../../assets/products-pure/manifest.json'
import { variants, availability } from '../../../config/catalog-availability-20261209.json'
import pricing from '../../../display-pricing.js'

const STORAGE = 'pp-cart'
const useBagEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
const keyOf = (id, size) => id + ':' + size
const confirmed = new Set(variants.map(x => keyOf(x.product_id, x.size)))
const images = new Map(pictures.map(x => [keyOf(x.product_id, x.size), '/' + x.file]))
const catalogRows = new Map()
for (const product of catalog) {
    for (const variant of product.variants) {
        const key = keyOf(product.id, variant.size)
        catalogRows.set(key, {
            key, id: product.id, name: product.name, size: variant.size,
            price: variant.price, stock: variant.stock_status,
        })
    }
}
const quantity = n => Number.isSafeInteger(n) && n > 0 && n <= 100
const editError = 'Open the full cart to review your saved items before editing this bag.'
const storageError = 'Your browser could not save this cart. Allow site storage and try again.'
const compact = s => String(s || '').replace(/\s/g, '').toLowerCase()
const unit = (row, currency) => {
    const cents = Math.round(row.price * 100)
    return (currency === 'CA$' ? pricing.cadCents(cents) : cents) / 100
}

// Keep USD as the stored unit, regardless of which display currency is active.
// Never authorize a price, stock status, product name or image from storage.
function rowsFrom(items, identify) {
    if (!Array.isArray(items)) throw Error(editError)
    const rows = new Map()
    for (const item of items) {
        const row = catalogRows.get(identify(item))
        if (!row || !quantity(item?.qty)) throw Error(editError)
        const qty = (rows.get(row.key)?.qty || 0) + item.qty
        if (!quantity(qty)) throw Error('A cart line can contain up to 100 units.')
        rows.set(row.key, {...row, qty})
    }
    return rows
}

function originalKey(line, products, finish) {
    if (catalogRows.has(line.key)) return line.key
    // TESOUND builds "title|variant" from a rotating product and a named finish.
    // Expect both "BPC-157" and "BPC-157 5 mg" titles. Never infer size from price.
    const matches = products.filter(p => {
        const title = compact(line.title)
        return (compact(line.variant) === compact(p.name) || !line.variant) &&
            (title === compact(p.name) || title === compact(p.name + p.size))
    })
    const p = matches.length === 1 ? matches[0] : matches.find(p => p === products[finish])
    if (!p) throw Error('Choose the product and size again.')
    return keyOf(p.id, p.size)
}

function requireEligibility() {
    const country = window.AltaLocale?.country
    if (country && country !== 'US') return
    const minimum = Math.max(21, Number(window.PureSite?.minimumAge) || 21)
    const consent = 'pure_age=' + minimum + '-v1'
    if (document.cookie.split(';').some(c => c.trim() === consent)) return
    const gate = document.getElementById('ap-age-dialog')
    if (country === 'US' && gate && window.AltaStore?.requireAgeConfirmation) {
        window.AltaStore.requireAgeConfirmation()
        if (gate.open) {
            gate.querySelector('[data-action="age-confirm"]')?.focus()
            throw Error('Confirm your eligibility before adding this item.')
        }
    }
    if (!window.confirm('Confirm you are ' + minimum + ' or older, meet any higher local age requirement and will use these materials only for laboratory research. Not for human or animal use.')) {
        throw Error('Age and laboratory research confirmation is required to add an item.')
    }
    document.cookie = consent + '; Max-Age=2592000; Path=/; SameSite=Lax' +
        (location.protocol === 'https:' ? '; Secure' : '')
}

function checkIncrease(row, previous, props) {
    const { products, currency } = props
    const nativeProduct = window.AltaStore?.product?.(row.id)
    const native = nativeProduct?.variants?.find(v => v.size === row.size)
    const stock = native?.stock_status || row.stock
    if (stock ? stock !== 'in_stock' : availability !== 'https://schema.org/InStock' || !confirmed.has(row.key)) {
        throw Error('This size is not confirmed available to order.')
    }
    const featured = products.find(p => keyOf(p.id, p.size) === row.key)
    if ((!previous && !featured) ||
        (featured && Math.round(featured.price * 100) !== Math.round(unit(row, currency) * 100)) ||
        (nativeProduct && (!native || native.price !== row.price))) {
        throw Error('This selection has changed. Refresh the page for current pricing.')
    }
}

function readStorage() {
    try { return localStorage.getItem(STORAGE) }
    catch { throw Error(storageError) }
}

function persist(rows, expected) {
    const payload = JSON.stringify(Array.from(rows.values(), ({key,id,name,size,price,qty}) =>
        ({key,id,name,size,price,qty})))
    if (readStorage() !== expected) throw Error('Your cart changed in another tab. Please try again.')
    try {
        localStorage.setItem(STORAGE, payload)
        if (readStorage() !== payload) throw Error(storageError)
        // Same invalidation used by storefront-v2.js when editing a saved list.
        localStorage.removeItem('ap-research-cart-origin-v1')
    } catch { throw Error(storageError) }
    return payload
}

export function useCart(products, currency) {
    const {bag} = useStore()
    const [message, setMessage] = useState('')
    const config = useRef()
    const cache = useRef({rows:new Map(), display:null, revision:0, active:false})
    const cart = cache.current
    config.current = {products, currency}

    function renderBag(close = false) {
        const {products, currency} = config.current
        cart.currency = currency
        cart.display = Array.from(cart.rows.values(), row => ({
            key: row.key, title: row.name, variant: row.size, qty: row.qty,
            image: products.find(p => keyOf(p.id,p.size) === row.key)?.image?.src || images.get(row.key) || '',
            price: unit(row, currency),
        }))
        setStore({bag:cart.display, ...(close ? {bagOpen:false} : {})})
    }

    function restore() {
        cart.revision++
        cart.pending = null
        cart.blocked = false
        if (!cart.preview) {
            try {
                cart.raw = readStorage()
                const data = cart.raw === null ? [] : JSON.parse(cart.raw)
                cart.rows = rowsFrom(data, x => keyOf(x?.id,x?.size))
            } catch (error) {
                cart.blocked = true
                setMessage(error.message === storageError ? storageError : editError)
            }
        }
        renderBag()
    }

    useEffect(() => {
        cart.active = true
        cart.preview = window.PURE_CART_PREVIEW === true
        restore()
        const onStorage = e => { if (!cart.preview && (e.key === STORAGE || e.key === null)) restore() }
        const onPage = e => { if (e.persisted) restore() }
        const onClick = event => {
            const button = event.target.closest?.('.ts2bag .lq button')
            if (button) {
                // The unmodified template clamps edits to 9. Native carts allow
                // 100, so an increase/decrease must never truncate a large line.
                const line = button.closest('.line')
                const index = [...line.parentElement.querySelectorAll('.line')].indexOf(line)
                const current = getStore().bag
                const label = button.getAttribute('aria-label')
                if (current[index]?.qty >= 9 && ['Increase','Decrease'].includes(label)) {
                    event.preventDefault()
                    event.stopPropagation()
                    const next = current[index].qty + (label === 'Increase' ? 1 : -1)
                    if (!quantity(next)) { setMessage('A cart line can contain up to 100 units.'); return }
                    setStore({bag:current.map((x,i) => i === index ? {...x,qty:next} : x)})
                }
            }
            const link = event.target.closest?.('a[href="/cart"]')
            if (!link) return
            if (cart.preview || cart.pending || link.getAttribute('aria-disabled') === 'true') {
                event.preventDefault()
                event.stopPropagation()
                if (cart.preview) setMessage('Preview only. Checkout is unavailable here.')
                else if (cart.pending) setMessage('Wait for the cart to finish saving.')
            }
        }
        window.addEventListener('storage', onStorage)
        window.addEventListener('pageshow', onPage)
        document.addEventListener('click', onClick, true)
        return () => {
            cart.active = false
            cart.revision++
            window.removeEventListener('storage', onStorage)
            window.removeEventListener('pageshow', onPage)
            document.removeEventListener('click', onClick, true)
        }
    }, [])

    useBagEffect(() => {
        if (!cart.active || bag !== getStore().bag || bag === cart.pending) return
        if (bag === cart.display) {
            if (currency !== cart.currency) renderBag()
            return
        }
        const rev = ++cart.revision
        cart.pending = bag
        const finish = getStore().finish
        async function update() {
            if (cart.blocked) throw Error(editError)
            const next = rowsFrom(bag, line => originalKey(line, products, finish))
            if (next.size > 60 && next.size > cart.rows.size) throw Error('A cart can contain up to 60 different items.')
            const additions = [...next.values()].filter(row => row.qty > (cart.rows.get(row.key)?.qty || 0))
            for (const row of additions) checkIncrease(row, cart.rows.get(row.key), {products,currency})
            if (additions.length && !cart.preview) {
                const locale = window.AltaLocale
                await (locale?.countryReady || locale?.ready)
                if (cart.revision !== rev || getStore().bag !== bag) return
                requireEligibility()
            }
            if (cart.revision !== rev || getStore().bag !== bag) return
            if (!cart.preview) cart.raw = persist(next, cart.raw)
            cart.rows = next
            cart.pending = null
            setMessage('')
            renderBag()
            if (!cart.preview) window.dispatchEvent(new CustomEvent('alta:cart', {detail:{count:next.size}}))
        }
        update().catch(error => {
            if (cart.revision !== rev) return
            restore()
            setStore({bagOpen:false})
            setMessage(error instanceof Error ? error.message : 'The cart was not saved. Please try again.')
        })
    }, [bag, currency])

    return {message, clearMessage: () => setMessage('')}
}
