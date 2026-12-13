const test=require("node:test");
const assert=require("node:assert/strict");
const {traceOrder}=require("../services/supplyChain");

const listing={
  _id:"listing-1",
  cropName:"Tomato",
  qualityGrade:"A",
  harvestDate:"2026-11-30"
};

function order(status,states){
  return {
    _id:"order-1",
    quantityKg:50,
    status,
    events:states.map((status,index)=>({
      status,
      at:`2026-12-0${index+1}T10:00:00Z`
    }))
  };
}

test("Complete fulfillment produces traceable history",()=>{
  const result=traceOrder(listing,
    order("received",[
      "reserved","dispatched","received"
    ])
  );

  assert.equal(result.status,"available");
  assert.equal(result.events.length,3);
  assert.equal(result.batch_reference,"listing-1");
  assert.equal(result.quantity_kg,50);
  assert.equal(result.harvest_date,"2026-11-30T00:00:00.000Z");
});

test("Cancelled reservation has valid history",()=>{
  const result=traceOrder(listing,
    order("cancelled",["reserved","cancelled"])
  );

  assert.equal(result.status,"available");
});

test("Skipping dispatch is detected",()=>{
  const result=traceOrder(listing,
    order("received",["reserved","received"])
  );

  assert.equal(result.status,"inconsistent");
});

test("Status mismatch is detected",()=>{
  const result=traceOrder(listing,
    order("received",["reserved"])
  );

  assert.equal(result.status,"inconsistent");
});

test("Missing harvest date is not fabricated",()=>{
  const result=traceOrder(
    {...listing,harvestDate:undefined},
    order("reserved",["reserved"])
  );

  assert.equal(result.harvest_date,null);
});

test("Seller quality grade is not certified",()=>{
  const result=traceOrder(listing,
    order("reserved",["reserved"])
  );

  assert.equal(result.quality.verification,"seller_declared");
  assert.equal(result.simulation,true);
});

test("Nonchronological events are detected",()=>{
  const value=order("dispatched",[
    "reserved","dispatched"
  ]);

  value.events[1].at="2026-11-01";

  assert.equal(
    traceOrder(listing,value).status,
    "inconsistent"
  );
});

test("Invalid timestamp is detected",()=>{
  const value=order("reserved",["reserved"]);
  value.events[0].at="invalid";

  assert.equal(
    traceOrder(listing,value).status,
    "inconsistent"
  );
});

test("Invalid quantity is detected",()=>{
  const value=order("reserved",["reserved"]);
  value.quantityKg=-10;

  assert.equal(
    traceOrder(listing,value).status,
    "inconsistent"
  );
});

test("Terminal fulfillment cannot be reopened",()=>{
  const result=traceOrder(listing,
    order("reserved",[
      "reserved","cancelled","reserved"
    ])
  );

  assert.equal(result.status,"inconsistent");
});
