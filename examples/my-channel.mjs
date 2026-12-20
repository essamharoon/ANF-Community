// Replace the sample data with a call to your own application.
import spec from './box-office.json' with {type:'json'}
import selection from './channel.json' with {type:'json'}
export {spec,selection}
export const handlers={
  async prices(){
    const offer={currency:'SAR',price:85,internalId:42}
    return {currency:offer.currency,price:offer.price}
  }
}
