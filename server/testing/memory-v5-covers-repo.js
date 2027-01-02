export function createMemoryV5CoversRepo({missing=false}={}){
 const rows=new Map(),key=x=>x.productId+'\0'+x.subjectId;
 return {async read(input){return missing?{missing:true}:{cover:rows.get(key(input))||null,missing:false}},async save(input){if(missing)return {missing:true};if(input.cover===null)rows.delete(key(input));else rows.set(key(input),{...input.cover});return {cover:input.cover,missing:false}}};
}
