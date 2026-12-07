export function RoomItemChoices({ rooms, items, selected, onChange, pricedItems }) {
  const quantities = new Map(selected.map(({ id, quantity }) => [id, quantity]));
  function setQuantity(id, quantity) {
    const otherItems = selected.filter(item => item.id !== id);
    onChange(quantity ? [...otherItems, { id, quantity }] : otherItems);
  }

  return <div className="room-item-choices">
    {rooms.map(room => {
      const roomItems = items.filter(item => item.roomId === room.id);
      if (!roomItems.length) return null;
      return <fieldset className="room-item-group" key={room.id}>
        <legend>{room.name}</legend>
        {roomItems.map(item => {
          const quantity = quantities.get(item.id) ?? 0;
          const quantityId = `room-quantity-${item.id}`;
          return <div key={item.id} className="room-item-choice">
            <label htmlFor={quantityId}>
              {item.maxQuantity === 1 && <input id={quantityId} type="checkbox" checked={Boolean(quantity)}
                onChange={event => setQuantity(item.id, event.target.checked ? 1 : 0)} />}
              <span>{item.name}{pricedItems && !pricedItems.includes(item.id) && <small>Pricing unavailable for current package and location</small>}</span>
            </label>
            {item.maxQuantity > 1 && <div className="room-item-quantity">
              <select id={quantityId} aria-label={`${room.name}, ${item.name} quantity`} value={quantity}
                onChange={event => setQuantity(item.id, Number(event.target.value))}>
                <option value={0}>Not included</option>
                {Array.from({ length: item.maxQuantity }, (_, index) => index + 1).map(value => <option value={value} key={value}>{value}</option>)}
              </select>
            </div>}
          </div>;
        })}
      </fieldset>;
    })}
  </div>;
}
