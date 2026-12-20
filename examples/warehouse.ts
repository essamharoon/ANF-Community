const ok={200:{description:'Success'}};
const bin={name:'bin',in:'path',required:true,schema:{type:'string'}};
export const stock={
 openapi:'3.1.0',info:{title:'Warehouse preview',version:'1'},
 components:{schemas:{Line:{type:'object',additionalProperties:false,
   properties:{sku:{type:'string'},quantity:{type:'integer'},fragile:{type:'boolean'}},required:['sku','quantity']}}},
 paths:{
  '/inventory':{get:{operationId:'listInventory',responses:ok}},
  '/bins/{bin}':{get:{operationId:'getBin',parameters:[bin],responses:ok}},
  '/bins/{bin}/holds':{post:{operationId:'holdStock',parameters:[bin],responses:ok,
    requestBody:{required:true,content:{'application/json':{schema:{
      type:'object',additionalProperties:false,required:['lines','until'],
      properties:{lines:{type:'array',maxItems:8,items:{$ref:'#/components/schemas/Line'}},until:{type:'string',format:'date'}}
    }}}}}},
  '/holds':{get:{operationId:'listHolds',responses:ok}},
  '/returns':{post:{operationId:'startReturn',responses:ok}},
  '/reports':{get:{operationId:'exportReport',responses:ok,parameters:[{name:'limit',in:'query',schema:{type:'integer'}}]}}
 }
};
