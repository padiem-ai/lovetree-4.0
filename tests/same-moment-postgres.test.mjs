import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree,addMoment} from '../src/domain.js';
import {applySchema,createPool} from '../server/db/postgres.js';
import {createShareRepo} from '../server/db/shares-postgres.js';
import {createStageIndexRepo} from '../server/db/stage-index-postgres.js';
import {createTreeVisibilityRepo} from '../server/db/tree-visibility-postgres.js';
import {createTreeDiscoverRepo} from '../server/db/tree-discover-postgres.js';
import {createSameMomentRepo} from '../server/db/same-moment-postgres.js';
import {sameMomentResult} from '../server/same-moment-service.js';
import {assertIsolatedTestDatabase} from '../server/testing/isolated-test-database.js';

const DATABASE_URL=process.env.LOVETREE_TEST_DATABASE_URL||'';
const skip=DATABASE_URL?false:'isolated PostgreSQL unavailable';
const video='https://youtu.be/AbC123xyZ_0';
const nowId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9);

test('#1865 공개 순간 집계는 현재 공개·소개·차단·숨김·시험 계정만 반영한다',{skip},async()=>{
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool=await createPool(DATABASE_URL,{max:4});
  try{
    await applySchema(pool);
    const productId='lt-same-'+nowId(), shares=createShareRepo(pool);
    const visibility=createTreeVisibilityRepo(pool), discover=createTreeDiscoverRepo(pool);
    const refs=new Map();
    const add=async(subjectId,{second=true}={})=>{
      const input={subject:'공연',title:'장면',emotion:'설렘',url:video};
      let tree=createTree({...input,startSeconds:10,endSeconds:20});
      tree.id='tree-'+subjectId;
      tree.moments[0].id='m0';
      for(let i=1;i<3;i++){
        const range=i===1&&second?{startSeconds:10,endSeconds:15}:{startSeconds:120+i*20,endSeconds:130+i*20};
        tree=addMoment(tree,{...input,...range},'m0');
        tree.moments[i].id='m'+i;
      }
      const shareId=('share-'+subjectId).padEnd(24,'x');
      await pool.query('INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,$3)',
        [productId,subjectId,{version:1,trees:[tree]}]);
      await shares.create({productId,subjectId,treeId:tree.id,shareId,entryMomentId:'m0',
        view:'book',momentCount:tree.moments.length});
      await visibility.set({productId,subjectId,treeId:tree.id,visibility:'public'});
      await discover.set({productId,subjectId,treeId:tree.id,discover:true});
      refs.set(subjectId,{shareId,treeId:tree.id});
    };
    for(const name of ['owner','human','human2','ai','private','unlisted','hidden','blocked-in','blocked-out','tester']){
      await add(name,{second:name==='human'});
    }
    await pool.query(`INSERT INTO lovetree_product_roles(product_id,subject_id,role)
      VALUES ($1,'ai','ai_customer'),($1,'tester','tester')`,[productId]);
    await createStageIndexRepo(pool).reconcile({productId});

    await visibility.set({productId,subjectId:'private',treeId:refs.get('private').treeId,visibility:'private'});
    await discover.set({productId,subjectId:'unlisted',treeId:refs.get('unlisted').treeId,discover:false});
    await pool.query(`INSERT INTO lovetree_community_hidden_shares(product_id,share_id,hidden_by)
      VALUES($1,$2,'test-moderator')`,[productId,refs.get('hidden').shareId]);
    await pool.query(`INSERT INTO lovetree_community_blocks(product_id,blocker_subject_id,blocked_subject_id)
      VALUES($1,'viewer','blocked-in'),($1,'blocked-out','viewer')`,[productId]);

    const repo=createSameMomentRepo(pool);
    const details=(shareId=refs.get('owner').shareId,viewerSubjectId='viewer')=>sameMomentResult(repo,
      {productId,viewerSubjectId,shareId,momentId:'m0'});
    const visible=await details();
    assert.equal(visible.peopleCount,2);
    assert.equal(visible.aiMemberCount,1);
    assert.equal(visible.matchingMomentCount,4);
    assert.equal(visible.representatives.length,2);
    assert.equal(JSON.stringify(visible).includes('human'),false);

    const anonymous=await details(refs.get('owner').shareId,null);
    assert.equal(anonymous.peopleCount,4,'비로그인 상태에는 특정 조회자의 차단을 적용할 수 없다');
    assert.equal(anonymous.aiMemberCount,1);
    for(const name of ['private','unlisted','hidden','tester']) {
      await assert.rejects(()=>details(refs.get(name).shareId),
        error=>error?.status===404,name);
    }
    await pool.query(`INSERT INTO lovetree_community_blocks(product_id,blocker_subject_id,blocked_subject_id)
      VALUES($1,'viewer','owner')`,[productId]);
    await assert.rejects(()=>details(),error=>error?.status===404);
  }finally{
    await pool.end();
  }
});
