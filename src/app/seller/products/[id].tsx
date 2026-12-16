import { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Platform, Pressable, ScrollView,
  StyleSheet, Switch, Text, TextInput, View
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../lib/auth-context';
import { uploadToCloudinary } from '../../../lib/cloudinary';
import { theme } from '../../../constants/theme';

type Form={
  title:string;description:string;price:string;quantity:string;
  item_condition:string;county:string;town:string;specific_location:string;
  negotiable:boolean;fulfillment_method:string;
  location_latitude:number|null;location_longitude:number|null;
};
type ExistingMedia={kind:'existing';id:string;media_url:string;media_type:string};
type NewMedia={kind:'new';asset:ImagePicker.ImagePickerAsset};
type MediaItem=ExistingMedia|NewMedia;

function message(title:string,text:string) {
  if(Platform.OS==='web')window.alert(`${title}\n\n${text}`);
  else Alert.alert(title,text);
}

export default function EditSellerProduct() {
  const {id}=useLocalSearchParams<{id:string}>();
  const {session}=useAuth();
  const [form,setForm]=useState<Form>({
    title:'',description:'',price:'',quantity:'1',item_condition:'used',
    county:'',town:'',specific_location:'',negotiable:false,
    fulfillment_method:'both',location_latitude:null,location_longitude:null
  });
  const [status,setStatus]=useState('');
  const [media,setMedia]=useState<MediaItem[]>([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);

  useEffect(()=>{
    let mounted=true;
    async function load(){
      if(!id||!session?.user?.id){setLoading(false);return;}
      const [{data,error},{data:mediaRows,error:mediaError}]=await Promise.all([
        supabase.from('listings')
          .select('id,seller_id,title,description,price,quantity,item_condition,county,town,specific_location,negotiable,fulfillment_method,location_latitude,location_longitude,status')
          .eq('id',id).eq('seller_id',session.user.id).maybeSingle(),
        supabase.from('listing_media')
          .select('id,media_url,media_type,sort_order')
          .eq('listing_id',id).order('sort_order',{ascending:true})
      ]);
      if(!mounted)return;
      if(error||!data){
        message('Product unavailable',error?.message||'This product could not be found.');
        router.replace('/seller/products' as Href);
      }else if(mediaError){
        message('Unable to load product media',mediaError.message);
      }else{
        setStatus(data.status);
        setForm({
          title:data.title,description:data.description,price:String(data.price),
          quantity:String(data.quantity),item_condition:data.item_condition,
          county:data.county,town:data.town,specific_location:data.specific_location||'',
          negotiable:data.negotiable,fulfillment_method:data.fulfillment_method||'both',
          location_latitude:data.location_latitude,location_longitude:data.location_longitude
        });
        setMedia((mediaRows||[]).map((m:any)=>({
          kind:'existing' as const,id:m.id,media_url:m.media_url,media_type:m.media_type
        })));
      }
      setLoading(false);
    }
    void load();
    return()=>{mounted=false;};
  },[id,session?.user?.id]);

  const change=(key:keyof Form,value:any)=>setForm(old=>({...old,[key]:value}));

  async function addMedia(){
    if(media.length>=8){message('Media limit','A product can have up to 8 photos or videos.');return;}
    const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();
    if(!permission.granted){message('Permission required','Allow photo library access to select product media.');return;}
    const result=await ImagePicker.launchImageLibraryAsync({
      mediaTypes:['images','videos'],allowsMultipleSelection:true,
      selectionLimit:8-media.length,quality:0.85
    });
    if(!result.canceled){
      setMedia(old=>[...old,...result.assets.map(asset=>({kind:'new' as const,asset}))].slice(0,8));
    }
  }

  function removeMedia(index:number){
    setMedia(old=>old.filter((_,i)=>i!==index));
  }

  function moveMedia(index:number,direction:-1|1){
    setMedia(old=>{
      const target=index+direction;
      if(target<0||target>=old.length)return old;
      const copy=[...old];
      [copy[index],copy[target]]=[copy[target],copy[index]];
      return copy;
    });
  }

  async function save(){
    if(!id||!session?.user?.id)return;
    if(form.title.trim().length<3||form.title.trim().length>120){
      message('Check product title','Use between 3 and 120 characters.');return;
    }
    if(form.description.trim().length<5||form.description.trim().length>5000){
      message('Check description','Use between 5 and 5000 characters.');return;
    }
    const price=Number(form.price),quantity=Number(form.quantity);
    if(!Number.isFinite(price)||price<=0||!Number.isInteger(quantity)||quantity<1){
      message('Check price and quantity','Enter a valid price and a whole-number quantity of at least 1.');return;
    }
    if(!form.county.trim()||!form.town.trim()){
      message('Location required','Enter the county and town.');return;
    }
    if(media.length>8){message('Media limit','Keep no more than 8 photos or videos.');return;}

    setSaving(true);
    try{
      // This RPC moves edited active/rejected products to pending first.
      // That enables the existing listing_media RLS rules for media edits.
      const changes={
        title:form.title.trim(),description:form.description.trim(),price,quantity,
        item_condition:form.item_condition,county:form.county.trim(),town:form.town.trim(),
        specific_location:form.specific_location.trim()||null,
        negotiable:form.negotiable,fulfillment_method:form.fulfillment_method,
        location_latitude:form.location_latitude,location_longitude:form.location_longitude
      };
      const {error:listingError}=await supabase.rpc('manage_fast_store_listing',{
        p_listing_id:id,p_action:'update',p_changes:changes
      });
      if(listingError)throw listingError;

      const keepIds=media.filter((m):m is ExistingMedia=>m.kind==='existing').map(m=>m.id);
      const removedIds=(await supabase.from('listing_media')
        .select('id').eq('listing_id',id)).data?.map(x=>x.id)
        .filter(mediaId=>!keepIds.includes(mediaId))||[];

      if(removedIds.length){
        const {error}=await supabase.from('listing_media')
          .delete().eq('listing_id',id).in('id',removedIds);
        if(error)throw error;
      }

      const orderedIds:string[]=[];
      for(const item of media){
        if(item.kind==='existing'){
          orderedIds.push(item.id);
        }else{
          const uploaded=await uploadToCloudinary(item.asset);
          const {data,error}=await supabase.from('listing_media').insert({
            listing_id:id,
            media_type:uploaded.resourceType==='video'?'video':'image',
            media_url:uploaded.url,
            sort_order:0
          }).select('id').single();
          if(error)throw error;
          orderedIds.push(data.id);
        }
      }

      for(let index=0;index<orderedIds.length;index++){
        const {error}=await supabase.from('listing_media')
          .update({sort_order:index}).eq('id',orderedIds[index]).eq('listing_id',id);
        if(error)throw error;
      }

      message('Product saved',status==='active'||status==='rejected'
        ?'Your changes and media have been saved. The product is now awaiting admin review.'
        :'Your product details and media have been updated.');
      router.replace('/seller/products' as Href);
    }catch(error:any){
      message('Unable to save product',error.message||'Please try again.');
    }finally{
      setSaving(false);
    }
  }

  if(loading)return <SafeAreaView style={styles.center}><ActivityIndicator color={theme.colors.orange}/></SafeAreaView>;

  const field=(label:string,key:keyof Form,placeholder:string,multiline=false)=>(
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={String(form[key]??'')} onChangeText={value=>change(key,value)}
        placeholder={placeholder} placeholderTextColor={theme.colors.muted}
        multiline={multiline} style={[styles.input,multiline&&styles.multiline]}/>
    </View>
  );

  return(
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable onPress={()=>router.canGoBack()?router.back():router.replace('/seller/products' as Href)}>
          <Text style={styles.back}>‹  My Products</Text>
        </Pressable>
        <Text style={styles.title}>Edit product</Text>
        {status==='active'&&<Text style={styles.notice}>Saving changes to a published product sends it back for admin review.</Text>}
        {status==='rejected'&&<Text style={styles.notice}>Correct the details and media. Saving will send the product for another review.</Text>}

        {field('Product title','title','Enter product title')}
        {field('Description','description','Describe your product',true)}
        {field('Price (KSh)','price','Enter price')}
        {field('Quantity','quantity','Available quantity')}

        <View style={styles.field}>
          <Text style={styles.label}>Condition</Text>
          <View style={styles.choices}>
            {['new','like_new','used','refurbished'].map(value=>(
              <Pressable key={value} onPress={()=>change('item_condition',value)}
                style={[styles.choice,form.item_condition===value&&styles.choiceActive]}>
                <Text style={[styles.choiceText,form.item_condition===value&&styles.choiceTextActive]}>{value.replace('_',' ')}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        {field('County','county','County')}
        {field('Town','town','Town')}
        {field('Specific location (optional)','specific_location','Area or landmark')}

        <View style={styles.field}>
          <Text style={styles.label}>Fulfilment</Text>
          <View style={styles.choices}>
            {['delivery','pickup','both'].map(value=>(
              <Pressable key={value} onPress={()=>change('fulfillment_method',value)}
                style={[styles.choice,form.fulfillment_method===value&&styles.choiceActive]}>
                <Text style={[styles.choiceText,form.fulfillment_method===value&&styles.choiceTextActive]}>{value==='both'?'Both':value}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.label}>Price is negotiable</Text>
          <Switch value={form.negotiable} onValueChange={value=>change('negotiable',value)} trackColor={{true:theme.colors.orange}}/>
        </View>

        <View style={styles.mediaHeading}>
          <View><Text style={styles.mediaTitle}>Product photos and videos</Text><Text style={styles.mediaHint}>{media.length} of 8 selected · First item is the cover</Text></View>
          <Pressable onPress={addMedia} style={styles.addMedia}><Text style={styles.addMediaText}>Add media</Text></Pressable>
        </View>

        {media.map((item,index)=>{
          const uri=item.kind==='existing'?item.media_url:item.asset.uri;
          const isVideo=item.kind==='existing'?item.media_type==='video':item.asset.type==='video';
          return(
            <View key={item.kind==='existing'?item.id:`new-${item.asset.uri}`} style={styles.mediaRow}>
              {isVideo
                ?<View style={styles.videoPreview}><Text style={styles.videoText}>VIDEO</Text></View>
                :<Image source={{uri}} style={styles.preview} contentFit="cover"/>}
              <View style={styles.mediaInfo}>
                <Text style={styles.mediaName}>{index===0?'Cover media':`Media ${index+1}`}</Text>
                <Text style={styles.mediaHint}>{isVideo?'Video':'Photo'}</Text>
              </View>
              <Pressable disabled={index===0} onPress={()=>moveMedia(index,-1)} style={styles.orderButton}><Text style={styles.orderText}>↑</Text></Pressable>
              <Pressable disabled={index===media.length-1} onPress={()=>moveMedia(index,1)} style={styles.orderButton}><Text style={styles.orderText}>↓</Text></Pressable>
              <Pressable onPress={()=>removeMedia(index)} style={styles.removeButton}><Text style={styles.removeText}>Remove</Text></Pressable>
            </View>
          );
        })}

        <Text style={styles.mediaNote}>Removing media detaches it from this listing. Previously uploaded originals may remain in Cloudinary storage.</Text>
        <Pressable disabled={saving} style={[styles.save,saving&&{opacity:0.6}]} onPress={save}>
          {saving?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.saveText}>Save product and media</Text>}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:theme.colors.background},
  center:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:theme.colors.background},
  container:{padding:18,paddingBottom:45,width:'100%',maxWidth:760,alignSelf:'center'},
  back:{fontSize:13,fontWeight:'700',color:theme.colors.secondary,paddingVertical:12},
  title:{fontSize:25,fontWeight:'900',color:theme.colors.text,marginBottom:15},
  notice:{padding:12,backgroundColor:theme.colors.cream,color:theme.colors.orangeDark,fontSize:12,lineHeight:18,borderRadius:7,marginBottom:15},
  field:{marginTop:14},
  label:{fontSize:12,fontWeight:'800',color:theme.colors.text,marginBottom:7},
  input:{minHeight:45,borderWidth:1,borderColor:theme.colors.border,borderRadius:7,paddingHorizontal:12,color:theme.colors.text,backgroundColor:theme.colors.surface,fontSize:13},
  multiline:{minHeight:115,textAlignVertical:'top',paddingTop:12},
  choices:{flexDirection:'row',flexWrap:'wrap',gap:8},
  choice:{paddingHorizontal:12,paddingVertical:10,borderWidth:1,borderColor:theme.colors.border,borderRadius:7,backgroundColor:theme.colors.surface},
  choiceActive:{backgroundColor:theme.colors.orange,borderColor:theme.colors.orange},
  choiceText:{fontSize:11,fontWeight:'700',color:theme.colors.secondary},
  choiceTextActive:{color:'#FFFFFF'},
  switchRow:{marginTop:18,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  mediaHeading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:25,marginBottom:10},
  mediaTitle:{fontSize:14,fontWeight:'900',color:theme.colors.text},
  mediaHint:{fontSize:10,color:theme.colors.secondary,marginTop:4},
  addMedia:{backgroundColor:theme.colors.cream,paddingHorizontal:12,paddingVertical:9,borderRadius:6},
  addMediaText:{fontSize:11,fontWeight:'900',color:theme.colors.orangeDark},
  mediaRow:{flexDirection:'row',alignItems:'center',gap:7,padding:8,backgroundColor:theme.colors.surface,borderWidth:1,borderColor:theme.colors.border,borderRadius:7,marginBottom:7},
  preview:{width:58,height:58,borderRadius:5,backgroundColor:theme.colors.cream},
  videoPreview:{width:58,height:58,borderRadius:5,backgroundColor:theme.colors.cream,alignItems:'center',justifyContent:'center'},
  videoText:{fontSize:10,fontWeight:'900',color:theme.colors.orangeDark},
  mediaInfo:{flex:1},
  mediaName:{fontSize:11,fontWeight:'800',color:theme.colors.text},
  orderButton:{padding:7,backgroundColor:theme.colors.cream,borderRadius:5},
  orderText:{fontSize:13,fontWeight:'900',color:theme.colors.orangeDark},
  removeButton:{padding:7},
  removeText:{fontSize:10,fontWeight:'800',color:theme.colors.danger},
  mediaNote:{fontSize:10,lineHeight:16,color:theme.colors.secondary,marginTop:10},
  save:{minHeight:50,alignItems:'center',justifyContent:'center',backgroundColor:theme.colors.orange,borderRadius:7,marginTop:22},
  saveText:{fontSize:13,fontWeight:'900',color:'#FFFFFF'}
});
